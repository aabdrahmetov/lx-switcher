import "./styles.css";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { convertLayout, detectDirection } from "./converter";
import { describeShortcutDraft } from "./shortcut-recorder";
import {
  createSelectionConversionRunner,
  type SelectionBackend,
  type ShortcutStatus,
} from "./selection-workflow";

type AppStatus = {
  shortcut: string;
  defaultShortcut: string;
  shortcutRegistered: boolean;
  shortcutError: string | null;
  backgroundEnabled: boolean;
  platformScope: string;
  canResetShortcut: boolean;
};

type StatusTone = ShortcutStatus["tone"];

const SHORTCUT_TRIGGERED_EVENT = "lx-switcher://shortcut-triggered";

const app = document.querySelector<HTMLDivElement>("#app");

if (!app) {
  throw new Error("Missing #app root element");
}

app.innerHTML = `
  <main class="layout">
    <header class="topbar">
      <div class="title-wrap">
        <p class="eyebrow">Background X11 layout switcher</p>
        <h1>lx-switcher</h1>
      </div>
    </header>

    <section class="panes">
      <label class="pane">
        <span>Input</span>
        <textarea id="input-text" placeholder="Ghbdtn, Vbh!" autofocus></textarea>
      </label>

      <label class="pane">
        <span>Corrected</span>
        <textarea id="output-text" readonly></textarea>
      </label>
    </section>

    <button id="settings-btn" class="settings-fab" type="button" aria-label="Open settings">
      <span aria-hidden="true">⚙</span>
    </button>

    <div id="settings-modal" class="modal-shell" hidden>
      <div id="settings-backdrop" class="modal-backdrop"></div>
      <section
        class="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <header class="modal-header">
          <div>
            <p class="eyebrow">Background conversion</p>
            <h2 id="settings-title">Settings</h2>
          </div>
          <button id="close-settings-btn" class="icon-button" type="button" aria-label="Close settings">
            <span aria-hidden="true">×</span>
          </button>
        </header>

        <section class="status-panel">
          <section class="shortcut-editor">
            <span class="status-label">Global shortcut</span>
            <strong id="shortcut-value">Loading...</strong>
            <p id="shortcut-draft" class="shortcut-draft">Press Record shortcut to change the active combo.</p>
            <p id="shortcut-help" class="shortcut-help">
              Use Ctrl, Alt, Shift, or Super with one supported key.
            </p>
            <div class="shortcut-actions">
              <button id="record-shortcut-btn" type="button">Record shortcut</button>
              <button id="cancel-recording-btn" class="secondary-button" type="button" hidden>
                Cancel recording
              </button>
            </div>
            <div class="shortcut-actions">
              <button id="save-shortcut-btn" type="button" disabled>Save</button>
              <button id="reset-shortcut-btn" class="secondary-button" type="button">
                Reset to default
              </button>
            </div>
          </section>

          <div>
            <span class="status-label">Platform</span>
            <strong id="platform-value">X11 only</strong>
          </div>
          <div>
            <span class="status-label">Background mode</span>
            <strong id="background-value">Enabled</strong>
          </div>
          <p id="runtime-status" class="runtime-status" data-tone="neutral">
            Initializing background conversion workflow...
          </p>
        </section>
      </section>
    </div>
  </main>
`;

const maybeInputEl = document.querySelector<HTMLTextAreaElement>("#input-text");
const maybeOutputEl = document.querySelector<HTMLTextAreaElement>("#output-text");
const maybeSettingsBtn = document.querySelector<HTMLButtonElement>("#settings-btn");
const maybeSettingsModalEl = document.querySelector<HTMLDivElement>("#settings-modal");
const maybeSettingsBackdropEl = document.querySelector<HTMLDivElement>("#settings-backdrop");
const maybeCloseSettingsBtn = document.querySelector<HTMLButtonElement>("#close-settings-btn");
const maybeShortcutValueEl = document.querySelector<HTMLElement>("#shortcut-value");
const maybeShortcutDraftEl = document.querySelector<HTMLElement>("#shortcut-draft");
const maybeShortcutHelpEl = document.querySelector<HTMLElement>("#shortcut-help");
const maybeRecordShortcutBtn = document.querySelector<HTMLButtonElement>("#record-shortcut-btn");
const maybeCancelRecordingBtn =
  document.querySelector<HTMLButtonElement>("#cancel-recording-btn");
const maybeSaveShortcutBtn = document.querySelector<HTMLButtonElement>("#save-shortcut-btn");
const maybeResetShortcutBtn = document.querySelector<HTMLButtonElement>("#reset-shortcut-btn");
const maybePlatformValueEl = document.querySelector<HTMLElement>("#platform-value");
const maybeBackgroundValueEl = document.querySelector<HTMLElement>("#background-value");
const maybeRuntimeStatusEl = document.querySelector<HTMLElement>("#runtime-status");

if (
  !maybeInputEl ||
  !maybeOutputEl ||
  !maybeSettingsBtn ||
  !maybeSettingsModalEl ||
  !maybeSettingsBackdropEl ||
  !maybeCloseSettingsBtn ||
  !maybeShortcutValueEl ||
  !maybeShortcutDraftEl ||
  !maybeShortcutHelpEl ||
  !maybeRecordShortcutBtn ||
  !maybeCancelRecordingBtn ||
  !maybeSaveShortcutBtn ||
  !maybeResetShortcutBtn ||
  !maybePlatformValueEl ||
  !maybeBackgroundValueEl ||
  !maybeRuntimeStatusEl
) {
  throw new Error("Missing required UI elements");
}

const inputEl = maybeInputEl;
const outputEl = maybeOutputEl;
const settingsBtn = maybeSettingsBtn;
const settingsModalEl = maybeSettingsModalEl;
const settingsBackdropEl = maybeSettingsBackdropEl;
const closeSettingsBtn = maybeCloseSettingsBtn;
const shortcutValueEl = maybeShortcutValueEl;
const shortcutDraftEl = maybeShortcutDraftEl;
const shortcutHelpEl = maybeShortcutHelpEl;
const recordShortcutBtn = maybeRecordShortcutBtn;
const cancelRecordingBtn = maybeCancelRecordingBtn;
const saveShortcutBtn = maybeSaveShortcutBtn;
const resetShortcutBtn = maybeResetShortcutBtn;
const platformValueEl = maybePlatformValueEl;
const backgroundValueEl = maybeBackgroundValueEl;
const runtimeStatusEl = maybeRuntimeStatusEl;

let appStatus: AppStatus | null = null;
let shortcutDraft: string | null = null;
let isRecordingShortcut = false;
let isSavingShortcut = false;

function openSettingsModal(): void {
  settingsModalEl.hidden = false;
}

function closeSettingsModal(): void {
  if (isRecordingShortcut) {
    stopShortcutRecording();
  }

  settingsModalEl.hidden = true;
  resetShortcutHelp();
}

function render(): void {
  const source = inputEl.value;
  const direction = detectDirection(source);
  outputEl.value = convertLayout(source, direction);
}

function setRuntimeStatus(message: string, tone: StatusTone): void {
  runtimeStatusEl.textContent = message;
  runtimeStatusEl.dataset.tone = tone;
}

function refreshShortcutControls(): void {
  const activeShortcut = appStatus?.shortcut ?? "";

  shortcutValueEl.textContent = activeShortcut || "Not registered";
  shortcutDraftEl.textContent = shortcutDraft
    ? `Draft: ${shortcutDraft}`
    : "Press Record shortcut to change the active combo.";
  saveShortcutBtn.disabled =
    isSavingShortcut ||
    shortcutDraft === null ||
    shortcutDraft === activeShortcut;
  resetShortcutBtn.disabled =
    isSavingShortcut || !appStatus?.canResetShortcut;
}

function applyAppStatus(status: AppStatus): void {
  appStatus = status;
  platformValueEl.textContent = status.platformScope;
  backgroundValueEl.textContent = status.backgroundEnabled ? "Enabled" : "Disabled";
  refreshShortcutControls();
}

function startShortcutRecording(): void {
  isRecordingShortcut = true;
  recordShortcutBtn.textContent = "Press keys...";
  cancelRecordingBtn.hidden = false;
  shortcutHelpEl.textContent =
    "Press the new combination now. Letters, digits, arrows, function keys, space, and common control keys are supported.";
}

function stopShortcutRecording(): void {
  isRecordingShortcut = false;
  recordShortcutBtn.textContent = "Record shortcut";
  cancelRecordingBtn.hidden = true;
}

function resetShortcutHelp(): void {
  shortcutHelpEl.textContent =
    "Use Ctrl, Alt, Shift, or Super with one supported key.";
}

async function saveShortcutDraft(): Promise<void> {
  if (!shortcutDraft || !appStatus || shortcutDraft === appStatus.shortcut || isSavingShortcut) {
    return;
  }

  isSavingShortcut = true;
  refreshShortcutControls();

  try {
    const status = await invoke<AppStatus>("set_global_shortcut", {
      payload: { shortcut: shortcutDraft },
    });
    applyAppStatus(status);
    shortcutDraft = null;
    refreshShortcutControls();
    setRuntimeStatus(`Shortcut updated to ${status.shortcut}.`, "success");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update shortcut.";
    setRuntimeStatus(message, "error");
  } finally {
    isSavingShortcut = false;
    refreshShortcutControls();
  }
}

async function resetShortcut(): Promise<void> {
  if (isSavingShortcut) {
    return;
  }

  isSavingShortcut = true;
  refreshShortcutControls();

  try {
    const status = await invoke<AppStatus>("reset_global_shortcut");
    applyAppStatus(status);
    shortcutDraft = null;
    refreshShortcutControls();
    setRuntimeStatus(`Shortcut reset to ${status.defaultShortcut}.`, "success");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to reset shortcut.";
    setRuntimeStatus(message, "error");
  } finally {
    isSavingShortcut = false;
    refreshShortcutControls();
  }
}

const selectionBackend: SelectionBackend = {
  captureSelection() {
    return invoke("capture_selection");
  },
  replaceSelection(payload) {
    return invoke("replace_selection", { payload });
  },
  cancelSelection(payload) {
    return invoke("cancel_selection", { payload });
  },
};

const selectionRunner = createSelectionConversionRunner(selectionBackend, (status) => {
  setRuntimeStatus(status.message, status.tone);
});

async function initializeBackgroundFlow(): Promise<void> {
  const status = await invoke<AppStatus>("get_app_status");
  applyAppStatus(status);

  if (status.shortcutRegistered) {
    setRuntimeStatus(`Ready. Select text anywhere and press ${status.shortcut}.`, "success");
  } else {
    setRuntimeStatus(
      status.shortcutError ?? `Failed to register ${status.shortcut}.`,
      "error",
    );
  }

  await listen(SHORTCUT_TRIGGERED_EVENT, () => {
    void selectionRunner.run();
  });

  const appWindow = getCurrentWindow();
  await appWindow.onCloseRequested((event) => {
    event.preventDefault();
    setRuntimeStatus(
      `Window hidden. ${appStatus?.shortcut ?? status.shortcut} remains active in the tray.`,
      "neutral",
    );
  });
}

inputEl.addEventListener("input", render);
settingsBtn.addEventListener("click", openSettingsModal);
closeSettingsBtn.addEventListener("click", closeSettingsModal);
settingsBackdropEl.addEventListener("click", closeSettingsModal);
recordShortcutBtn.addEventListener("click", startShortcutRecording);
cancelRecordingBtn.addEventListener("click", () => {
  stopShortcutRecording();
  resetShortcutHelp();
});
saveShortcutBtn.addEventListener("click", () => {
  void saveShortcutDraft();
});
resetShortcutBtn.addEventListener("click", () => {
  void resetShortcut();
});

document.addEventListener("keydown", (event) => {
  if (settingsModalEl.hidden) {
    return;
  }

  if (isRecordingShortcut) {
    event.preventDefault();
    event.stopPropagation();

    const draft = describeShortcutDraft(event);
    if (draft.valid) {
      shortcutDraft = draft.accelerator;
      stopShortcutRecording();
      shortcutHelpEl.textContent = `Captured ${draft.display}. Save to apply it.`;
      refreshShortcutControls();
      return;
    }

    shortcutHelpEl.textContent = draft.message;
    return;
  }

  if (event.key === "Escape") {
    closeSettingsModal();
  }
});

render();
refreshShortcutControls();
void initializeBackgroundFlow();
