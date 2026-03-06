# lx-switcher

Minimal desktop text layout converter for Linux (Ubuntu), inspired by Punto Switcher.

`lx-switcher` lets you paste text typed in the wrong keyboard layout and instantly get corrected text:
- Left panel: `Input`
- Right panel: `Corrected`
- `Swap` button: force reverse conversion direction

## Stack

- [Tauri v2](https://tauri.app/)
- Vanilla TypeScript + Vite
- Vitest for unit tests

## Features (R1)

- Fast `ru <-> en` keyboard-layout conversion
- Auto direction detection (`en->ru` / `ru->en`)
- Compact two-column desktop UI (baseline `900x560`)
- No extra features beyond core conversion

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
- UI is intentionally minimal and utility-first
