use std::{
    collections::HashMap,
    sync::Mutex,
    thread,
    time::{Duration, Instant},
};

use enigo::{
    Direction::{Click, Press, Release},
    Enigo, Key, Keyboard, Settings,
};
use serde::{Deserialize, Serialize};
use serde_json::Value as JsonValue;
use tauri::{
    image::Image, menu::MenuBuilder, tray::TrayIconBuilder, AppHandle, Emitter, Manager, Runtime,
    State, WindowEvent,
};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_store::StoreExt;
use uuid::Uuid;

const DEFAULT_GLOBAL_SHORTCUT: &str = "Ctrl+Alt+Space";
const SETTINGS_STORE_PATH: &str = "settings.json";
const GLOBAL_SHORTCUT_KEY: &str = "globalShortcut";
const SHORTCUT_TRIGGERED_EVENT: &str = "lx-switcher://shortcut-triggered";
const TRAY_OPEN_ID: &str = "tray-open";
const TRAY_QUIT_ID: &str = "tray-quit";
const COPY_WAIT_TIMEOUT: Duration = Duration::from_millis(900);
const COPY_WAIT_STEP: Duration = Duration::from_millis(75);
const COPY_DISPATCH_DELAY: Duration = Duration::from_millis(120);
const PASTE_DISPATCH_DELAY: Duration = Duration::from_millis(120);

#[derive(Default)]
struct ShortcutRegistrationState {
    current_shortcut: Mutex<String>,
    error: Mutex<Option<String>>,
}

#[derive(Default)]
struct SelectionState {
    inner: Mutex<SelectionRuntimeState>,
}

#[derive(Default)]
struct SelectionRuntimeState {
    active: bool,
    sessions: HashMap<String, SelectionSession>,
}

#[derive(Clone)]
struct SelectionSession {
    clipboard_restore: ClipboardRestore,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SelectionCapture {
    token: String,
    text: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReplaceSelectionPayload {
    token: String,
    replacement_text: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CancelSelectionPayload {
    token: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SetGlobalShortcutPayload {
    shortcut: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AppStatus {
    shortcut: String,
    default_shortcut: String,
    shortcut_registered: bool,
    shortcut_error: Option<String>,
    background_enabled: bool,
    platform_scope: &'static str,
    can_reset_shortcut: bool,
}

#[derive(Clone, Debug)]
enum ClipboardRestore {
    Text(String),
    Image(Image<'static>),
    Clear,
}

#[derive(Debug)]
enum CaptureError {
    Busy,
}

impl CaptureError {
    fn message(&self) -> String {
        match self {
            Self::Busy => "Selection conversion is already running.".to_string(),
        }
    }
}

fn begin_capture(state: &SelectionState) -> Result<(), CaptureError> {
    let mut inner = state.inner.lock().expect("selection state poisoned");
    if inner.active {
        return Err(CaptureError::Busy);
    }

    inner.active = true;
    Ok(())
}

fn finish_capture_with_session(
    state: &SelectionState,
    token: String,
    session: SelectionSession,
) -> SelectionCapture {
    let mut inner = state.inner.lock().expect("selection state poisoned");
    inner.sessions.insert(token.clone(), session);
    SelectionCapture {
        token,
        text: String::new(),
    }
}

fn abort_capture(state: &SelectionState) {
    let mut inner = state.inner.lock().expect("selection state poisoned");
    inner.active = false;
}

fn get_session(state: &SelectionState, token: &str) -> Result<SelectionSession, String> {
    let inner = state.inner.lock().expect("selection state poisoned");
    inner
        .sessions
        .get(token)
        .cloned()
        .ok_or_else(|| "Selection session was not found or already finished.".to_string())
}

fn finish_session(state: &SelectionState, token: &str) -> Result<(), String> {
    let mut inner = state.inner.lock().expect("selection state poisoned");
    inner
        .sessions
        .remove(token)
        .ok_or_else(|| "Selection session was not found or already finished.".to_string())?;
    inner.active = false;
    Ok(())
}

fn current_shortcut(state: &ShortcutRegistrationState) -> String {
    let shortcut = state
        .current_shortcut
        .lock()
        .expect("shortcut state poisoned")
        .clone();

    if shortcut.is_empty() {
        DEFAULT_GLOBAL_SHORTCUT.to_string()
    } else {
        shortcut
    }
}

fn set_current_shortcut(state: &ShortcutRegistrationState, shortcut: &str) {
    *state
        .current_shortcut
        .lock()
        .expect("shortcut state poisoned") = shortcut.to_string();
}

fn set_shortcut_error(state: &ShortcutRegistrationState, error: Option<String>) {
    *state.error.lock().expect("shortcut state poisoned") = error;
}

fn read_shortcut_error(state: &ShortcutRegistrationState) -> Option<String> {
    state.error.lock().expect("shortcut state poisoned").clone()
}

fn build_app_status<R: Runtime>(
    app: &AppHandle<R>,
    state: &ShortcutRegistrationState,
) -> AppStatus {
    let shortcut = current_shortcut(state);
    AppStatus {
        shortcut_registered: app.global_shortcut().is_registered(shortcut.as_str()),
        shortcut_error: read_shortcut_error(state),
        background_enabled: true,
        platform_scope: "X11 only",
        can_reset_shortcut: shortcut != DEFAULT_GLOBAL_SHORTCUT,
        shortcut,
        default_shortcut: DEFAULT_GLOBAL_SHORTCUT.to_string(),
    }
}

fn normalize_shortcut(shortcut: &str) -> Result<String, String> {
    let normalized = shortcut.trim();
    if normalized.is_empty() {
        return Err("Shortcut cannot be empty.".to_string());
    }

    Ok(normalized.to_string())
}

fn restore_clipboard<R: Runtime>(
    app: &AppHandle<R>,
    restore: ClipboardRestore,
) -> Result<(), String> {
    match restore {
        ClipboardRestore::Text(text) => app
            .clipboard()
            .write_text(text)
            .map_err(|error| format!("Failed to restore clipboard text: {error}")),
        ClipboardRestore::Image(image) => app
            .clipboard()
            .write_image(&image)
            .map_err(|error| format!("Failed to restore clipboard image: {error}")),
        ClipboardRestore::Clear => app
            .clipboard()
            .clear()
            .map_err(|error| format!("Failed to clear clipboard: {error}")),
    }
}

fn send_shortcut<R: Runtime>(app: &AppHandle<R>, key: char) -> Result<(), String> {
    if std::env::var("XDG_SESSION_TYPE")
        .unwrap_or_default()
        .to_lowercase()
        != "x11"
    {
        return Err("Global selection conversion is only supported on X11.".to_string());
    }

    let mut enigo = Enigo::new(&Settings::default())
        .map_err(|error| format!("Input backend init failed: {error}"))?;
    enigo
        .key(Key::Control, Press)
        .map_err(|error| format!("Failed to press Control: {error}"))?;
    let result = enigo
        .key(Key::Unicode(key), Click)
        .map_err(|error| format!("Failed to send shortcut key: {error}"));
    let release_result = enigo
        .key(Key::Control, Release)
        .map_err(|error| format!("Failed to release Control: {error}"));

    if let Err(error) = result {
        return Err(error);
    }

    if let Err(error) = release_result {
        return Err(error);
    }

    let _ = app;
    Ok(())
}

fn read_text_clipboard<R: Runtime>(app: &AppHandle<R>) -> Option<String> {
    app.clipboard().read_text().ok()
}

fn read_clipboard_restore<R: Runtime>(app: &AppHandle<R>) -> ClipboardRestore {
    if let Ok(text) = app.clipboard().read_text() {
        return ClipboardRestore::Text(text);
    }

    if let Ok(image) = app.clipboard().read_image() {
        return ClipboardRestore::Image(image.to_owned());
    }

    ClipboardRestore::Clear
}

fn capture_selection_blocking<R: Runtime>(
    app: AppHandle<R>,
) -> Result<(SelectionCapture, SelectionSession), String> {
    let restore = read_clipboard_restore(&app);
    let sentinel = format!("__lx_switcher_capture__{}", Uuid::new_v4());

    app.clipboard()
        .write_text(&sentinel)
        .map_err(|error| format!("Failed to prepare clipboard capture: {error}"))?;

    send_shortcut(&app, 'c')?;
    thread::sleep(COPY_DISPATCH_DELAY);

    let started = Instant::now();
    loop {
        if let Some(current) = read_text_clipboard(&app) {
            if current != sentinel {
                return Ok((
                    SelectionCapture {
                        token: Uuid::new_v4().to_string(),
                        text: current,
                    },
                    SelectionSession {
                        clipboard_restore: restore,
                    },
                ));
            }
        }

        if started.elapsed() >= COPY_WAIT_TIMEOUT {
            restore_clipboard(&app, restore)?;
            return Err("Could not capture selected text from the active application.".to_string());
        }

        thread::sleep(COPY_WAIT_STEP);
    }
}

fn replace_selection_blocking<R: Runtime>(
    app: AppHandle<R>,
    replacement_text: String,
    session: SelectionSession,
) -> Result<(), String> {
    app.clipboard()
        .write_text(&replacement_text)
        .map_err(|error| format!("Failed to stage replacement text: {error}"))?;

    send_shortcut(&app, 'v')?;
    thread::sleep(PASTE_DISPATCH_DELAY);

    restore_clipboard(&app, session.clipboard_restore)
}

fn cancel_selection_blocking<R: Runtime>(
    app: AppHandle<R>,
    session: SelectionSession,
) -> Result<(), String> {
    restore_clipboard(&app, session.clipboard_restore)
}

fn show_main_window<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window("main") {
        window.show()?;
        window.unminimize()?;
        window.set_focus()?;
    }

    Ok(())
}

fn save_shortcut_setting<R: Runtime>(app: &AppHandle<R>, shortcut: &str) -> Result<(), String> {
    let store = app
        .store(SETTINGS_STORE_PATH)
        .map_err(|error| format!("Failed to open settings store: {error}"))?;
    store.set(
        GLOBAL_SHORTCUT_KEY.to_string(),
        JsonValue::String(shortcut.to_string()),
    );
    store
        .save()
        .map_err(|error| format!("Failed to persist shortcut: {error}"))
}

fn load_saved_shortcut<R: Runtime>(app: &AppHandle<R>) -> Result<Option<String>, String> {
    let store = app
        .store(SETTINGS_STORE_PATH)
        .map_err(|error| format!("Failed to open settings store: {error}"))?;

    Ok(store
        .get(GLOBAL_SHORTCUT_KEY)
        .and_then(|value| value.as_str().map(str::to_string))
        .filter(|value| !value.trim().is_empty()))
}

fn register_shortcut<R: Runtime>(app: &AppHandle<R>, shortcut: &str) -> Result<(), String> {
    app.global_shortcut()
        .on_shortcut(shortcut, |app, _, event| {
            if event.state == ShortcutState::Released {
                let _ = app.emit(SHORTCUT_TRIGGERED_EVENT, ());
            }
        })
        .map_err(|error| format!("Failed to register {shortcut}: {error}"))
}

fn unregister_shortcut<R: Runtime>(app: &AppHandle<R>, shortcut: &str) -> Result<(), String> {
    if !app.global_shortcut().is_registered(shortcut) {
        return Ok(());
    }

    app.global_shortcut()
        .unregister(shortcut)
        .map_err(|error| format!("Failed to unregister {shortcut}: {error}"))
}

fn apply_shortcut_change<R: Runtime>(
    app: &AppHandle<R>,
    state: &ShortcutRegistrationState,
    requested_shortcut: &str,
) -> Result<AppStatus, String> {
    let new_shortcut = normalize_shortcut(requested_shortcut)?;
    let previous_shortcut = current_shortcut(state);

    if new_shortcut == previous_shortcut {
        set_shortcut_error(state, None);
        return Ok(build_app_status(app, state));
    }

    unregister_shortcut(app, previous_shortcut.as_str())?;

    if let Err(register_error) = register_shortcut(app, new_shortcut.as_str()) {
        let restore_result = register_shortcut(app, previous_shortcut.as_str());
        let message = match restore_result {
            Ok(()) => register_error,
            Err(restore_error) => format!(
                "{register_error}. Also failed to restore previous shortcut: {restore_error}"
            ),
        };
        set_shortcut_error(state, Some(message.clone()));
        return Err(message);
    }

    if let Err(save_error) = save_shortcut_setting(app, new_shortcut.as_str()) {
        let _ = unregister_shortcut(app, new_shortcut.as_str());
        let restore_result = register_shortcut(app, previous_shortcut.as_str());
        let message = match restore_result {
            Ok(()) => save_error,
            Err(restore_error) => {
                format!("{save_error}. Also failed to restore previous shortcut: {restore_error}")
            }
        };
        set_shortcut_error(state, Some(message.clone()));
        return Err(message);
    }

    set_current_shortcut(state, new_shortcut.as_str());
    set_shortcut_error(state, None);
    Ok(build_app_status(app, state))
}

fn initialize_shortcut<R: Runtime>(
    app: &AppHandle<R>,
    state: &ShortcutRegistrationState,
) -> Result<(), String> {
    let stored_shortcut = load_saved_shortcut(app)?;
    let candidate = stored_shortcut
        .clone()
        .unwrap_or_else(|| DEFAULT_GLOBAL_SHORTCUT.to_string());

    match register_shortcut(app, candidate.as_str()) {
        Ok(()) => {
            set_current_shortcut(state, candidate.as_str());
            set_shortcut_error(state, None);
            Ok(())
        }
        Err(error) => {
            if candidate == DEFAULT_GLOBAL_SHORTCUT {
                set_current_shortcut(state, DEFAULT_GLOBAL_SHORTCUT);
                set_shortcut_error(state, Some(error.clone()));
                return Ok(());
            }

            match register_shortcut(app, DEFAULT_GLOBAL_SHORTCUT) {
                Ok(()) => {
                    set_current_shortcut(state, DEFAULT_GLOBAL_SHORTCUT);
                    if let Err(save_error) = save_shortcut_setting(app, DEFAULT_GLOBAL_SHORTCUT) {
                        set_shortcut_error(
                            state,
                            Some(format!(
                                "{error}. Restored default shortcut {DEFAULT_GLOBAL_SHORTCUT}, but failed to persist it: {save_error}"
                            )),
                        );
                        return Ok(());
                    }
                    set_shortcut_error(
                        state,
                        Some(format!(
                            "{error}. Restored default shortcut {DEFAULT_GLOBAL_SHORTCUT}."
                        )),
                    );
                }
                Err(default_error) => {
                    set_current_shortcut(state, DEFAULT_GLOBAL_SHORTCUT);
                    set_shortcut_error(
                        state,
                        Some(format!(
                            "{error}. Also failed to restore default shortcut {DEFAULT_GLOBAL_SHORTCUT}: {default_error}"
                        )),
                    );
                }
            }
            Ok(())
        }
    }
}

#[tauri::command]
async fn capture_selection(
    app: AppHandle,
    selection_state: State<'_, SelectionState>,
) -> Result<SelectionCapture, String> {
    begin_capture(&selection_state).map_err(|error| error.message())?;

    let app_for_task = app.clone();
    let result =
        tauri::async_runtime::spawn_blocking(move || capture_selection_blocking(app_for_task))
            .await
            .map_err(|error| error.to_string())?;

    match result {
        Ok((capture, session)) => {
            let SelectionCapture { token, text } = capture;
            let mut stored_capture = finish_capture_with_session(&selection_state, token, session);
            stored_capture.text = text;
            Ok(stored_capture)
        }
        Err(error) => {
            abort_capture(&selection_state);
            Err(error)
        }
    }
}

#[tauri::command]
async fn replace_selection(
    app: AppHandle,
    payload: ReplaceSelectionPayload,
    selection_state: State<'_, SelectionState>,
) -> Result<(), String> {
    let token = payload.token;
    let replacement_text = payload.replacement_text;
    let session = get_session(&selection_state, token.as_str())?;
    let result = tauri::async_runtime::spawn_blocking(move || {
        replace_selection_blocking(app, replacement_text, session)
    })
    .await
    .map_err(|error| error.to_string())?;

    match result {
        Ok(()) => finish_session(&selection_state, token.as_str()),
        Err(error) => Err(error),
    }
}

#[tauri::command]
async fn cancel_selection(
    app: AppHandle,
    payload: CancelSelectionPayload,
    selection_state: State<'_, SelectionState>,
) -> Result<(), String> {
    let token = payload.token;
    let session = get_session(&selection_state, token.as_str())?;
    tauri::async_runtime::spawn_blocking(move || cancel_selection_blocking(app, session))
        .await
        .map_err(|error| error.to_string())??;
    finish_session(&selection_state, token.as_str())
}

#[tauri::command]
fn get_app_status(
    app: AppHandle,
    shortcut_state: State<'_, ShortcutRegistrationState>,
) -> AppStatus {
    build_app_status(&app, &shortcut_state)
}

#[tauri::command]
fn set_global_shortcut(
    app: AppHandle,
    payload: SetGlobalShortcutPayload,
    shortcut_state: State<'_, ShortcutRegistrationState>,
) -> Result<AppStatus, String> {
    apply_shortcut_change(&app, &shortcut_state, payload.shortcut.as_str())
}

#[tauri::command]
fn reset_global_shortcut(
    app: AppHandle,
    shortcut_state: State<'_, ShortcutRegistrationState>,
) -> Result<AppStatus, String> {
    apply_shortcut_change(&app, &shortcut_state, DEFAULT_GLOBAL_SHORTCUT)
}

fn setup_tray<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let menu = MenuBuilder::new(app)
        .text(TRAY_OPEN_ID, "Open")
        .text(TRAY_QUIT_ID, "Quit")
        .build()?;

    let mut tray = TrayIconBuilder::with_id("main-tray").menu(&menu);

    if let Some(icon) = app.default_window_icon().cloned() {
        tray = tray.icon(icon);
    }

    tray.on_menu_event(|app, event| match event.id().as_ref() {
        TRAY_OPEN_ID => {
            let _ = show_main_window(app);
        }
        TRAY_QUIT_ID => {
            app.exit(0);
        }
        _ => {}
    })
    .build(app)?;

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_store::Builder::default().build())
        .manage(ShortcutRegistrationState::default())
        .manage(SelectionState::default())
        .invoke_handler(tauri::generate_handler![
            capture_selection,
            replace_selection,
            cancel_selection,
            get_app_status,
            set_global_shortcut,
            reset_global_shortcut
        ])
        .setup(|app| {
            setup_tray(app.handle())?;
            let shortcut_state = app.state::<ShortcutRegistrationState>();
            initialize_shortcut(app.handle(), &shortcut_state)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }

            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
