<h1>
  <img src="assets/cloudplay-logo.png" alt="CloudPlay Logo" width="72" align="absmiddle" />
  &nbsp;CloudPlay
</h1>

> *The social music 3D app.*

🌐 **Main Presentation & Guides:** [Wholebitmedia — CloudPlay](https://sites.google.com/view/wholebitmedia/cloudplay)

---

## Promo Video

[![Watch the CloudPlay Promo Video on Google Drive](assets/cloudplay-promo-thumb.jpg)](https://drive.google.com/file/d/1YqGFv_yuWwAExjCrYu62DeVh_SGsK2Zc/view?usp=drivesdk)

▶️ **[Watch CloudPlay Promo Final.mov on Google Drive](https://drive.google.com/file/d/1YqGFv_yuWwAExjCrYu62DeVh_SGsK2Zc/view?usp=drivesdk)**

---

## Key Features

- **Unified Multi-Source Streaming:** Stream and queue tracks across local libraries, self-hosted servers (Subsonic, Navidrome, Jellyfin, Plex), cloud storage (Google Drive, Dropbox), and web sources (SoundCloud, Bandcamp, YouTube, podcasts) in one player.
- **Chameleon Glass Mode & 3D Party Room:** Switch into translucent **Glass Mode** while you work, or launch the **3D Party Stage** supporting `.VRM`, `.GLB`, `.GLTF`, `.FBX`, `.OBJ`, `.DAE`, `.STL`, and `.PLY` avatars plus beat-synced FBX dance patterns.
- **Live Group Playlists & Real-Time Mixes:** Sign in to listen to group playlists live with friends, send community jam invites, and co-create mixes in real time.
- **Public Jams on The Vine:** Discover and tune into public jams and personal stations within a radius you set.
- **Random Queue & Mobile Streaming:** Import your local music library, toggle smooth random queueing, and stream straight to your phone.
- **Movies, Video & Photo Playlists:** Watch videos, collect images, and organize both into playlists alongside your audio.
- **YouTube PiP & Commercial Fade:** Queue YouTube videos/playlists or Takeout history with automatic commercial detection and crossfading.
- **Voice Commands & Multi-Language UI:** Control playback hands-free with built-in voice commands and live multi-language interface translation.
- **Local OS Keychain Security:** Credentials and tokens are stored locally using your operating system's native keychain (`keyring`).

---

## Connecting Services & Streaming From Your Own Server

### Adding Streaming & Cloud Services
Open **Sources & Importer** in CloudPlay to link all of your music and media catalogs into one queue:
- **Self-Hosted Media Servers:** Connect **Subsonic**, **Navidrome**, **Jellyfin**, or **Plex** with your server URL and login—credentials stay encrypted locally in your OS keychain.
- **Cloud Storage:** Link **Google Drive** or **Dropbox** to stream audio, video, and image libraries directly from your cloud folders.
- **Web & Social Sources:** Add **SoundCloud**, **Bandcamp**, **YouTube** (tracks, playlists, or Takeout `watch-history.json`), and **Podcasts** / RSS feeds.
- **Local Files & Mobile Sync:** Import local folders on desktop and stream your library and random queues straight to your phone.

### Creating a Music Server to Stream From
1. **Pick a lightweight server:** Install **Navidrome** (Subsonic API), **Jellyfin**, or **Plex** on your PC, Mac, NAS, or home server and point it to your music library folder.
2. **Make it reachable:** Access it on your local network or expose it securely over HTTPS (e.g., via Tailscale, Cloudflare Tunnel, or a reverse proxy) so mobile devices can connect away from home.
3. **Connect in CloudPlay:** In **Sources & Importer**, choose your server type, enter the server URL and credentials, and test the connection.
4. **Broadcast & Jam:** Play from your personal station, invite friends to listen to live group playlists, or open a public jam in **The Vine**.

For step-by-step mobile setup, see the **Mobile Sources & Servers** guide on [Wholebitmedia — CloudPlay](https://sites.google.com/view/wholebitmedia/cloudplay).

---

## Downloads

| Platform | Download | Notes |
|---|---|---|
| **Mac (Universal)** | [CloudPlay-macOS-Universal.zip](https://drive.google.com/file/d/1xaT0EPtlZLwLuW-fk028FefqDJj-HE9H/view?usp=drivesdk) | Apple Silicon & Intel `.dmg` / `.app` |
| **Android** | [CloudPlay-Android-APK.zip](https://drive.google.com/file/d/1CQhw0cR762_OUPAFqa5aK-Bjr4Jg9GW5/view?usp=drivesdk) | Unsigned Android `.apk` |
| **iOS** | [CloudPlay-iOS.zip](https://drive.google.com/file/d/1JArma7WD731iYcWDV5QrdM5bPDOTogBN/view?usp=drivesdk) | Unsigned `.xcarchive` |
| **PC (Windows)** | [CloudPlay-Windows-Installers.zip](https://drive.google.com/file/d/18s3Ve6LcScP80iKVRdFPPF7hCy6LkIW2/view?usp=drivesdk) | Windows `.msi` & `.exe` (NSIS) |
| **GitHub Releases** | [All Releases](https://github.com/Whole-Bit-Media/Cloudplayer/releases) | Desktop release artifacts & source tags |

---

## Requirements

### Running CloudPlay
- **Windows:** Windows 10 or Windows 11 (64-bit) with Microsoft Edge WebView2 Runtime (pre-installed on Windows 11).
- **macOS:** macOS 12+ (Apple Silicon or Intel Universal binary).
- **Android:** Android 8.0+ (enable *Install unknown apps* when sideloading the APK).
- **iOS:** iOS 15+ (requires signing/sideloading the unsigned `.xcarchive` via Xcode or a signing tool).
- **Optional:** GPU with WebGL2/WebGPU support for 3D Party / Chameleon Glass visualizers, microphone permission for Voice Commands, and local media/server access (Subsonic/Jellyfin/Plex/Google Drive).

### Building from Source
- **Node.js 24+** (`npm`)
- **Rust (`cargo` / `rustc`)**
- **Windows:** Visual Studio 2022 Build Tools with *Desktop development with C++* (`VCTools`)
- **macOS:** Xcode Command Line Tools (`xcode-select --install`) and `aarch64-apple-darwin` + `x86_64-apple-darwin` Rust targets

```bash
# Quick web preview (no Rust required)
cd cloudplay/source
npm install
npm run dev
```

```powershell
# Native Tauri desktop build
cd cloudplay/source
npm install
npm run tauri build
```

---

## Bug Reports & Support

Found a bug or playback issue in CloudPlay? Submit a report through our **Bug Report Kiosk** — every submission is logged directly to our public tracking sheet:

- **Google Sheet Log:** [CloudPlay Bug Reports (Google Sheet)](https://docs.google.com/spreadsheets/d/1MfhK-UYD6u6mrxnUZ4PP-dGiyyEY43-kE81ajT2dJXw/edit?resourcekey=&gid=1505370326#gid=1505370326)
- **Bug Report Form:** [CloudPlay Bug Report Kiosk](https://docs.google.com/forms/d/e/1FAIpQLSfJTHC0CVyB9sgu1YHGloWJwwhAUl15jAr8GiYGm5Zh05dCZw/viewform?usp=header) *(also embedded on [Wholebitmedia — CloudPlay](https://sites.google.com/view/wholebitmedia/cloudplay))*
- **Direct Response Email:** `wholebitmedia@gmail.com`
- **GitHub Issues:** [Whole-Bit-Media/Cloudplayer Issues](https://github.com/Whole-Bit-Media/Cloudplayer/issues)

---

## Roadmap

<!-- Blank roadmap section for upcoming milestones -->

