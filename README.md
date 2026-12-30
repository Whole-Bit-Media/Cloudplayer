# FAZER / CloudPlay v0.7.0 — Social Multi-Source Music & 3D Proxy Room Studio

Built with **Tauri 2.0 (Rust)** + **TypeScript / React / Web Audio / Three.js**.

## Option 1: Try Immediately (No Rust Required)
```bash
cd cloudplay/source
npm install
npm run dev
# Open http://localhost:1420
```

## Option 2: Run / Build Native Windows Desktop App (Tauri 2.0)
Tauri compiles the Rust loopback streaming proxy & OS keychain backend, so **Rust (`cargo`)** and **Visual Studio C++ Build Tools** must be installed once on Windows:

```powershell
# 1. Install Rust (adds cargo & rustc to PATH)
winget install Rustlang.Rustup

# 2. Install Visual Studio C++ Build Tools (required by Rust on Windows)
winget install Microsoft.VisualStudio.2022.BuildTools --override "--quiet --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

**Close and reopen your terminal** so `cargo` is on your `PATH`, verify with `cargo --version`, then run:

```powershell
cd cloudplay/source
npm.cmd install
npm.cmd run tauri dev      # Launch native Windows desktop app
npm.cmd run tauri build    # Build Windows .msi / .exe installer
```

> **Windows Tip:** If PowerShell blocks `npm`, use `npm.cmd`. If `rustc.exe` hits `STATUS_HEAP_CORRUPTION` (`0xc0000374`) under heavy parallel compilation, limit build threads: `$env:CARGO_BUILD_JOBS="2"; npm.cmd run tauri dev`.

## Option 2B: Run / Build Native macOS Desktop App (Apple Silicon & Intel)
Install Xcode Command Line Tools and Rust once on macOS:

```bash
xcode-select --install
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
cd cloudplay/source
npm install
npm run tauri dev                                      # Launch native macOS desktop app
npm run tauri build -- --target universal-apple-darwin # Build Universal .dmg (Apple Silicon + Intel)
```

## YouTube Videos, Playlists & Commercial Fade
- Paste YouTube video URLs (`watch?v=...`, `youtu.be/...`) or playlist links (`playlist?list=...`) into **+ YouTube Video / Playlist** to queue them as upcoming tracks or play immediately.
- Import your YouTube Takeout `watch-history.json` / `watch-history.html` or replay any item directly from **Listening History**.
- Built-in commercial detection automatically crossfades into the next upcoming track (or ducks audio during ads) via the floating YouTube PiP dock.

## Option 3: Build Windows (.msi/.exe) & macOS Universal (.dmg) Automatically on GitHub
Push this folder to a private GitHub repository and push a version tag:
```bash
git init && git add . && git commit -m "FAZER / CloudPlay v0.8.0"
gh repo create cloudplay-desktop --private --source=. --push
git tag v0.8.0 && git push origin v0.8.0
```
GitHub Actions (`.github/workflows/release-desktop.yml`) will automatically compile the Rust backend for **Windows (.msi/.exe)** and **macOS Universal (.dmg for Apple Silicon + Intel)** and publish both installers directly to your GitHub Release.

See `DOSSIER_AND_ROADMAP.md` in the repository root for the full investor & community feature dossier and phased roadmap.

## Verification Commands
```bash
cd cloudplay/source && npm run typecheck
cd cloudplay-import && cargo test
```
