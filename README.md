# lx-switcher

Desktop text layout converter for Linux (Ubuntu), inspired by Punto Switcher.

`lx-switcher` now supports two workflows:
- Select text in any X11 app and press `Ctrl+Alt+Space` to convert it in place.
- Use the desktop window for manual paste-and-convert with live preview.

## Stack

- [Tauri v2](https://tauri.app/)
- Vanilla TypeScript + Vite
- Vitest for unit tests

## Features

- Fast `ru <-> en` keyboard-layout conversion
- Auto direction detection (`en->ru` / `ru->en`)
- Global shortcut for in-place conversion in external X11 apps
- Editable global shortcut in settings, saved between launches
- Clipboard restore after shortcut-based conversion
- Tray/background mode so the shortcut works after closing the window
- Compact two-column desktop UI (baseline `900x560`)

## Requirements (Ubuntu)

### 1) Node.js + npm

Use Node 20+ recommended.

### 2) Rust toolchain

```bash
curl https://sh.rustup.rs -sSf | sh
source "$HOME/.cargo/env"
```

### 3) Tauri Linux dependencies

```bash
sudo apt update
sudo apt install -y \
  libglib2.0-dev \
  libgtk-3-dev \
  libwebkit2gtk-4.1-dev \
  libjavascriptcoregtk-4.1-dev \
  libsoup-3.0-dev \
  librsvg2-dev \
  build-essential \
  curl \
  wget \
  file \
  libxdo-dev \
  libssl-dev
```

## Development

```bash
npm install
npm run tauri dev
```

## Global shortcut workflow

`v1` global conversion targets Linux `X11` sessions only.

1. Start `lx-switcher`
2. Select mistyped text in a browser, editor, messenger, or document app
3. Press your configured global shortcut (default: `Ctrl+Alt+Space`)
4. `lx-switcher` copies the selection, converts the layout, pastes the result back, and restores your previous clipboard text

If you close the main window, the app stays active in the system tray.
Use the tray menu to reopen the window or quit the app.

You can change the shortcut from the settings modal opened by the gear button.

## Tests

```bash
npm run test
```

## Build (release)

```bash
npm run tauri build
```

Debian package will be created in:

`src-tauri/target/release/bundle/deb/`

Install locally:

```bash
sudo apt install ./src-tauri/target/release/bundle/deb/*.deb
```

## Update

Build the new `.deb` package, then reinstall it:

```bash
npm run tauri build
sudo apt install ./src-tauri/target/release/bundle/deb/*.deb
```

## Uninstall

Remove app package:

```bash
sudo apt remove lx-switcher
```

Remove app package with unused dependencies:

```bash
sudo apt autoremove --purge lx-switcher
```

## App identity and icon

- App name: `lx-switcher`
- Bundle identifier: `com.aiba.lx-switcher`
- Icon source used: `lx-switcher.svg`

Regenerate icon set (if SVG changes):

```bash
npm run tauri icon ./lx-switcher.svg
```

## Project structure

```text
src/
  main.ts           # UI + interaction wiring
  converter.ts      # layout conversion + direction detection
  converter.test.ts # unit tests
  styles.css        # compact desktop layout
src-tauri/
  tauri.conf.json   # app/window/bundle config
  src/lib.rs        # Tauri runtime entry
```

## Notes

- Current baseline window size: `900x560`
- Minimum window size: `900x560`
- Global shortcut support is intentionally `X11`-only in this release
