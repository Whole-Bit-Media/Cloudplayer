mod auth;
mod history;
mod loopback;
mod taskbar;

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Manager, State};
use reqwest::Client;
use serde::Serialize;
use tokio::sync::RwLock;

use auth::TokenVault;
use history::{append_history_record, HistoryRecord};
use loopback::{start_loopback_server, LoopbackHandle};

#[derive(Clone, Copy)]
struct PreGlassWindowBounds {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    maximized: bool,
    fullscreen: bool,
}

#[derive(Clone, Copy, serde::Deserialize)]
struct GlassInteractiveRect {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

static PRE_GLASS_BOUNDS: OnceLock<Mutex<Option<PreGlassWindowBounds>>> = OnceLock::new();
static GLASS_INTERACTIVE_RECTS: OnceLock<Mutex<Vec<GlassInteractiveRect>>> = OnceLock::new();
static GLASS_PASS_THROUGH_ACTIVE: AtomicBool = AtomicBool::new(false);
static GLASS_PASS_THROUGH_GEN: AtomicU64 = AtomicU64::new(0);
static GLASS_LAST_IGNORE: AtomicBool = AtomicBool::new(false);

fn pre_glass_bounds_slot() -> &'static Mutex<Option<PreGlassWindowBounds>> {
    PRE_GLASS_BOUNDS.get_or_init(|| Mutex::new(None))
}

fn glass_interactive_rects_slot() -> &'static Mutex<Vec<GlassInteractiveRect>> {
    GLASS_INTERACTIVE_RECTS.get_or_init(|| Mutex::new(Vec::new()))
}

fn stop_pass_through_watcher(window: &tauri::WebviewWindow) {
    GLASS_PASS_THROUGH_ACTIVE.store(false, Ordering::SeqCst);
    GLASS_PASS_THROUGH_GEN.fetch_add(1, Ordering::SeqCst);
    GLASS_LAST_IGNORE.store(false, Ordering::SeqCst);
    #[cfg(desktop)]
    let _ = window.set_ignore_cursor_events(false);
    #[cfg(not(desktop))]
    let _ = window;
}

fn start_pass_through_watcher(window: tauri::WebviewWindow) {
    #[cfg(not(desktop))]
    {
        let _ = window;
        return;
    }
    #[cfg(desktop)]
    {
    GLASS_PASS_THROUGH_ACTIVE.store(true, Ordering::SeqCst);
    let gen = GLASS_PASS_THROUGH_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    GLASS_LAST_IGNORE.store(false, Ordering::SeqCst);
    #[cfg(desktop)]
    let _ = window.set_ignore_cursor_events(false);
    #[cfg(not(desktop))]
    let _ = window;

    tauri::async_runtime::spawn(async move {
        let mut was_hotkey_down = false;
        loop {
            if !GLASS_PASS_THROUGH_ACTIVE.load(Ordering::SeqCst)
                || GLASS_PASS_THROUGH_GEN.load(Ordering::SeqCst) != gen
            {
                break;
            }

            #[cfg(target_os = "windows")]
            {
                use windows::Win32::Foundation::POINT;
                use windows::Win32::UI::Input::KeyboardAndMouse::{
                    GetAsyncKeyState, VK_LBUTTON, VK_MENU, VK_SHIFT,
                };
                use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

                let (hotkey_down, left_down, cursor_pt) = unsafe {
                    let alt = (GetAsyncKeyState(VK_MENU.0 as i32) as u16 & 0x8000) != 0;
                    let shift = (GetAsyncKeyState(VK_SHIFT.0 as i32) as u16 & 0x8000) != 0;
                    let g_key = (GetAsyncKeyState(0x47) as u16 & 0x8000) != 0;
                    let lbtn = (GetAsyncKeyState(VK_LBUTTON.0 as i32) as u16 & 0x8000) != 0;
                    let mut pt = POINT { x: 0, y: 0 };
                    let has_pt = GetCursorPos(&mut pt).is_ok();
                    (alt && shift && g_key, lbtn, if has_pt { Some(pt) } else { None })
                };

                // Global OS-level Alt+Shift+G escape works even when another app/desktop has focus
                if hotkey_down && !was_hotkey_down {
                    stop_pass_through_watcher(&window);
                    let _ = window.eval(
                        "window.dispatchEvent(new CustomEvent('fazer:pass-through-disabled'));",
                    );
                    break;
                }
                was_hotkey_down = hotkey_down;

                // Keep pointer capture alive while actively dragging a floating panel or slider
                let currently_ignoring = GLASS_LAST_IGNORE.load(Ordering::SeqCst);
                if !(left_down && !currently_ignoring) {
                    if let (Some(pt), Ok(origin)) = (cursor_pt, window.inner_position()) {
                        let sf = window.scale_factor().unwrap_or(1.0).max(0.5);
                        let lx = (pt.x as f64 - origin.x as f64) / sf;
                        let ly = (pt.y as f64 - origin.y as f64) / sf;
                        let edge_band = 10.0_f64;
                        let over_window_edge = window
                            .inner_size()
                            .ok()
                            .map(|sz| {
                                let w = sz.width as f64 / sf;
                                let h = sz.height as f64 / sf;
                                let inside = lx >= 0.0 && lx <= w && ly >= 0.0 && ly <= h;
                                inside
                                    && (lx <= edge_band
                                        || lx >= (w - edge_band).max(0.0)
                                        || ly <= edge_band
                                        || ly >= (h - edge_band).max(0.0))
                            })
                            .unwrap_or(false);
                        let rects = glass_interactive_rects_slot()
                            .lock()
                            .map(|g| g.clone())
                            .unwrap_or_default();
                        let pad = 8.0_f64;
                        let over_interactive = over_window_edge
                            || rects.iter().any(|r| {
                                r.width > 0.0
                                    && r.height > 0.0
                                    && lx >= r.x - pad
                                    && lx <= r.x + r.width + pad
                                    && ly >= r.y - pad
                                    && ly <= r.y + r.height + pad
                            });
                        // Never lock out the window if no interactive rects have been reported yet
                        let should_ignore = !rects.is_empty() && !over_interactive;
                        if should_ignore != currently_ignoring {
                            GLASS_LAST_IGNORE.store(should_ignore, Ordering::SeqCst);
                            let _ = window.set_ignore_cursor_events(should_ignore);
                        }
                    }
                }
            }

            #[cfg(not(target_os = "windows"))]
            {
                let _ = was_hotkey_down;
                if let (Ok(cursor), Ok(origin)) =
                    (window.cursor_position(), window.inner_position())
                {
                    let sf = window.scale_factor().unwrap_or(1.0).max(0.5);
                    let lx = (cursor.x - origin.x as f64) / sf;
                    let ly = (cursor.y - origin.y as f64) / sf;
                    let edge_band = 10.0_f64;
                    let over_window_edge = window
                        .inner_size()
                        .ok()
                        .map(|sz| {
                            let w = sz.width as f64 / sf;
                            let h = sz.height as f64 / sf;
                            let inside = lx >= 0.0 && lx <= w && ly >= 0.0 && ly <= h;
                            inside
                                && (lx <= edge_band
                                    || lx >= (w - edge_band).max(0.0)
                                    || ly <= edge_band
                                    || ly >= (h - edge_band).max(0.0))
                        })
                        .unwrap_or(false);
                    let rects = glass_interactive_rects_slot()
                        .lock()
                        .map(|g| g.clone())
                        .unwrap_or_default();
                    let pad = 8.0_f64;
                    let over_interactive = over_window_edge
                        || rects.iter().any(|r| {
                            r.width > 0.0
                                && r.height > 0.0
                                && lx >= r.x - pad
                                && lx <= r.x + r.width + pad
                                && ly >= r.y - pad
                                && ly <= r.y + r.height + pad
                        });
                    let should_ignore = !rects.is_empty() && !over_interactive;
                    let currently_ignoring = GLASS_LAST_IGNORE.load(Ordering::SeqCst);
                    if should_ignore != currently_ignoring {
                        GLASS_LAST_IGNORE.store(should_ignore, Ordering::SeqCst);
                        let _ = window.set_ignore_cursor_events(should_ignore);
                    }
                }
            }

            tokio::time::sleep(Duration::from_millis(32)).await;
        }
    });
    }
}

struct AppState {
    #[allow(dead_code)]
    vault: Arc<TokenVault>,
    loopback: RwLock<Option<LoopbackHandle>>,
}

#[tauri::command]
async fn get_loopback_stream_url(
    source: String,
    track_id: String,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let guard = state.loopback.read().await;
    let handle = guard
        .as_ref()
        .ok_or_else(|| "Loopback server not initialized".to_string())?;
    Ok(handle.stream_url(&source, &track_id))
}

#[tauri::command]
fn compute_track_match_key(title: String, artist: String) -> String {
    cloudplay_import::matcher::match_key(&title, &artist)
}

#[tauri::command]
fn record_listening_history(app: AppHandle, record: HistoryRecord) -> Result<String, String> {
    append_history_record(&app, &record)
}

#[tauri::command]
fn set_chameleon_window(
    window: tauri::WebviewWindow,
    enabled: bool,
    layer: String,
    click_through: bool,
    pull_fullscreen: Option<bool>,
) -> Result<(), String> {
    #[cfg(not(desktop))]
    {
        let _ = (window, enabled, layer, click_through, pull_fullscreen);
        return Ok(());
    }
    #[cfg(desktop)]
    {
    let currently_decorated = window.is_decorated().unwrap_or(!enabled);

    if enabled {
        // Snapshot pre-glass window bounds once so exiting Glass restores the previous desktop frame
        if let Ok(mut guard) = pre_glass_bounds_slot().lock() {
            if guard.is_none() {
                if let (Ok(pos), Ok(size)) = (window.outer_position(), window.outer_size()) {
                    *guard = Some(PreGlassWindowBounds {
                        x: pos.x,
                        y: pos.y,
                        width: size.width,
                        height: size.height,
                        maximized: window.is_maximized().unwrap_or(false),
                        fullscreen: window.is_fullscreen().unwrap_or(false),
                    });
                }
            }
        }

        if currently_decorated {
            let _ = window.set_decorations(false);
            let _ = window.set_shadow(false);
        }

        // Pull into borderless full-screen glass across the active monitor while preserving DWM alpha transparency
        if pull_fullscreen.unwrap_or(false) {
            if let Ok(Some(monitor)) = window.current_monitor() {
                let work = monitor.work_area();
                let full = monitor.size();
                let mut target_w = work.size.width;
                let mut target_h = work.size.height;
                if target_w == full.width && target_h == full.height && target_h > 1 {
                    target_h -= 1;
                }
                let _ = window.unmaximize();
                let _ = window.set_position(tauri::Position::Physical(work.position));
                let _ = window.set_size(tauri::Size::Physical(tauri::PhysicalSize::new(
                    target_w, target_h,
                )));
            } else {
                let _ = window.maximize();
            }
        }

        match layer.as_str() {
            "top" => {
                let _ = window.set_always_on_bottom(false);
                let _ = window.set_always_on_top(true);
            }
            "bottom" => {
                let _ = window.set_always_on_top(false);
                let _ = window.set_always_on_bottom(true);
            }
            _ => {
                let _ = window.set_always_on_top(false);
                let _ = window.set_always_on_bottom(false);
            }
        }

        if click_through {
            start_pass_through_watcher(window.clone());
        } else {
            stop_pass_through_watcher(&window);
        }
    } else {
        let _ = window.set_always_on_top(false);
        let _ = window.set_always_on_bottom(false);
        stop_pass_through_watcher(&window);
        if !currently_decorated {
            let _ = window.set_decorations(true);
            let _ = window.set_shadow(true);
        }
        let saved = pre_glass_bounds_slot()
            .lock()
            .ok()
            .and_then(|mut guard| guard.take());
        if let Some(prev) = saved {
            let _ = window.set_fullscreen(prev.fullscreen);
            if prev.maximized {
                let _ = window.maximize();
            } else {
                let _ = window.unmaximize();
                let _ = window.set_size(tauri::Size::Physical(tauri::PhysicalSize::new(
                    prev.width.max(375),
                    prev.height.max(640),
                )));
                let _ = window.set_position(tauri::Position::Physical(
                    tauri::PhysicalPosition::new(prev.x, prev.y),
                ));
            }
        }
    }

    Ok(())
    }
}

#[tauri::command]
fn set_glass_interactive_rects(rects: Vec<GlassInteractiveRect>) -> Result<(), String> {
    if let Ok(mut guard) = glass_interactive_rects_slot().lock() {
        *guard = rects;
    }
    Ok(())
}

#[tauri::command]
fn set_cursor_pass_through(window: tauri::WebviewWindow, ignore: bool) -> Result<(), String> {
    if ignore {
        start_pass_through_watcher(window);
    } else {
        stop_pass_through_watcher(&window);
    }
    Ok(())
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if url.contains('\0') || url.contains('\r') || url.contains('\n') {
        return Err("Invalid URL characters".to_string());
    }
    if !(url.starts_with("https://") || url.starts_with("http://") || url.starts_with("mailto:")) {
        return Err("Only http://, https://, and mailto: URLs are allowed".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer.exe")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Failed to open external link: {e}"))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Failed to open external link: {e}"))?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Failed to open external link: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
fn reveal_in_file_manager(path: String) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() || trimmed.contains('\0') || trimmed.contains('\r') || trimmed.contains('\n') {
        return Err("Invalid local path".to_string());
    }
    let target = std::path::PathBuf::from(trimmed);
    if !target.exists() {
        return Err(format!("Local file or folder was not found on disk: {}", trimmed));
    }
    let canonical = target.canonicalize().unwrap_or(target);

    #[cfg(target_os = "windows")]
    {
        let cleaned = canonical.to_string_lossy().to_string();
        let win_path = cleaned.strip_prefix(r"\\?\").unwrap_or(&cleaned);
        if canonical.is_dir() {
            std::process::Command::new("explorer.exe")
                .arg(win_path)
                .spawn()
                .map_err(|e| format!("Failed to open File Explorer: {e}"))?;
        } else {
            std::process::Command::new("explorer.exe")
                .arg(format!("/select,{}", win_path))
                .spawn()
                .map_err(|e| format!("Failed to reveal file in Explorer: {e}"))?;
        }
    }
    #[cfg(target_os = "macos")]
    {
        if canonical.is_dir() {
            std::process::Command::new("open")
                .arg(&canonical)
                .spawn()
                .map_err(|e| format!("Failed to open folder in Finder: {e}"))?;
        } else {
            std::process::Command::new("open")
                .arg("-R")
                .arg(&canonical)
                .spawn()
                .map_err(|e| format!("Failed to reveal file in Finder: {e}"))?;
        }
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let dir = if canonical.is_dir() {
            canonical.as_path()
        } else {
            canonical.parent().unwrap_or(canonical.as_path())
        };
        std::process::Command::new("xdg-open")
            .arg(dir)
            .spawn()
            .map_err(|e| format!("Failed to open file manager: {e}"))?;
    }
    Ok(())
}

fn resolve_cloudplay_artwork_cache_dir(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    let base = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("Failed to locate local data directory: {e}"))?;
    let cache_dir = base.join("CloudPlay").join("ArtworkCache");
    std::fs::create_dir_all(&cache_dir)
        .map_err(|e| format!("Failed to create CloudPlay/ArtworkCache directory: {e}"))?;
    Ok(cache_dir)
}

fn sanitize_artwork_key(raw: &str) -> Result<String, String> {
    let cleaned: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .take(64)
        .collect();
    if cleaned.is_empty() {
        return Err("Invalid artwork cache key".to_string());
    }
    Ok(cleaned)
}

fn b64_decode(input: &str) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u32 = 0;
    for b in input.bytes() {
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' | b'\r' | b'\n' | b' ' | b'\t' => continue,
            _ => return Err("Invalid base64 character".to_string()),
        };
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xff) as u8);
        }
    }
    Ok(out)
}

fn b64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3f) as usize] as char);
        out.push(if chunk.len() > 1 { TABLE[((triple >> 6) & 0x3f) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[(triple & 0x3f) as usize] as char } else { '=' });
    }
    out
}

#[tauri::command]
fn get_cloudplay_artwork_dir(app: AppHandle) -> Result<String, String> {
    let dir = resolve_cloudplay_artwork_cache_dir(&app)?;
    Ok(dir.to_string_lossy().to_string())
}

#[tauri::command]
fn save_cloudplay_artwork(app: AppHandle, key: String, base64_jpeg: String) -> Result<String, String> {
    let safe_key = sanitize_artwork_key(&key)?;
    let dir = resolve_cloudplay_artwork_cache_dir(&app)?;
    let bytes = b64_decode(base64_jpeg.trim())?;
    if bytes.is_empty() || bytes.len() > 2 * 1024 * 1024 {
        return Err("Artwork payload size out of bounds".to_string());
    }
    let file_path = dir.join(format!("{}.jpg", safe_key));
    std::fs::write(&file_path, bytes)
        .map_err(|e| format!("Failed to write cached artwork: {e}"))?;
    Ok(file_path.to_string_lossy().to_string())
}

#[tauri::command]
fn load_cloudplay_artwork(app: AppHandle, key: String) -> Result<Option<String>, String> {
    let safe_key = sanitize_artwork_key(&key)?;
    let dir = resolve_cloudplay_artwork_cache_dir(&app)?;
    let file_path = dir.join(format!("{}.jpg", safe_key));
    if !file_path.exists() {
        return Ok(None);
    }
    let bytes = std::fs::read(&file_path)
        .map_err(|e| format!("Failed to read cached artwork: {e}"))?;
    if bytes.is_empty() {
        return Ok(None);
    }
    let b64 = b64_encode(&bytes);
    Ok(Some(format!("data:image/jpeg;base64,{}", b64)))
}

fn score_folder_image_name(file_name: &str, hint_lower: &str) -> Option<(i32, &'static str)> {
    let lower = file_name.to_lowercase();
    let mime = if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".gif") {
        "image/gif"
    } else if lower.ends_with(".bmp") {
        "image/bmp"
    } else if lower.ends_with(".avif") {
        "image/avif"
    } else {
        return None;
    };
    let stem = lower.rsplit_once('.').map(|(s, _)| s).unwrap_or(&lower).trim();
    let mut score = if matches!(stem, "cover" | "folder" | "front" | "albumart" | "album_art" | "album-art") {
        100
    } else if stem.starts_with("cover") || stem.starts_with("folder") || stem.starts_with("front") || stem.starts_with("album") || stem.starts_with("artwork") {
        85
    } else if stem.starts_with("art") || stem.starts_with("jacket") || stem.starts_with("sleeve") || stem.starts_with("booklet") || stem.starts_with("cd") || stem.starts_with("disc") || stem.starts_with("thumb") {
        65
    } else if stem.contains("cover") || stem.contains("front") || stem.contains("folder") || stem.contains("artwork") || stem.contains("album") {
        50
    } else {
        20
    };
    if !hint_lower.is_empty() && hint_lower.len() >= 2 {
        if stem == hint_lower {
            score += 95;
        } else if stem.contains(hint_lower) || hint_lower.contains(stem) && stem.len() >= 3 {
            score += 55;
        }
    }
    Some((score, mime))
}

#[tauri::command]
fn crawl_local_folder_image(path: String, hint: Option<String>) -> Result<Option<String>, String> {
    let cleaned = path.trim();
    if cleaned.is_empty() || cleaned.contains(' ') {
        return Ok(None);
    }
    let target = std::path::PathBuf::from(cleaned);
    let base_dir = if target.is_dir() {
        target
    } else {
        match target.parent() {
            Some(p) if p.is_dir() => p.to_path_buf(),
            _ => return Ok(None),
        }
    };

    let hint_lower = hint.unwrap_or_default().trim().to_lowercase();
    let mut dirs_to_scan: Vec<std::path::PathBuf> = vec![base_dir.clone()];

    // Check common artwork subfolders inside the track/album folder
    if let Ok(entries) = std::fs::read_dir(&base_dir) {
        for entry in entries.flatten() {
            if let Ok(ft) = entry.file_type() {
                if ft.is_dir() {
                    let name = entry.file_name().to_string_lossy().to_lowercase();
                    if matches!(
                        name.as_str(),
                        "artwork" | "album artwork" | "covers" | "cover" | "scans" | "images" | "art" | "booklet" | "pics" | "photos"
                    ) {
                        dirs_to_scan.push(entry.path());
                    }
                }
            }
        }
    }

    // If inside a multi-disc subfolder (CD1, Disc 1, etc.), also check its immediate parent folder
    if let Some(leaf) = base_dir.file_name().map(|n| n.to_string_lossy().to_lowercase()) {
        if leaf.starts_with("cd") || leaf.starts_with("disc") || leaf.starts_with("disk") || leaf.starts_with("side") {
            if let Some(parent) = base_dir.parent() {
                if parent.is_dir() {
                    dirs_to_scan.push(parent.to_path_buf());
                }
            }
        }
    }

    let mut best: Option<(i32, std::path::PathBuf, &'static str)> = None;
    for dir in dirs_to_scan {
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let Ok(meta) = entry.metadata() else { continue };
            if !meta.is_file() || meta.len() == 0 || meta.len() > 12 * 1024 * 1024 {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if let Some((score, mime)) = score_folder_image_name(&name, &hint_lower) {
                if best.as_ref().map(|(s, _, _)| score > *s).unwrap_or(true) {
                    best = Some((score, entry.path(), mime));
                }
            }
        }
    }

    let Some((_, best_path, mime)) = best else {
        return Ok(None);
    };
    let bytes = std::fs::read(&best_path)
        .map_err(|e| format!("Failed to read folder cover image: {e}"))?;
    if bytes.is_empty() {
        return Ok(None);
    }
    let b64 = b64_encode(&bytes);
    Ok(Some(format!("data:{};base64,{}", mime, b64)))
}

#[tauri::command]
fn close_app_window(app: AppHandle, window: tauri::WebviewWindow) -> Result<(), String> {
    let _ = window.close();
    app.exit(0);
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OllamaModelDto {
    name: String,
    size: u64,
    parameter_size: Option<String>,
    family: Option<String>,
    modified_at: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OllamaDetectDto {
    connected: bool,
    base_url: String,
    models: Vec<OllamaModelDto>,
    error: Option<String>,
}

fn validate_ollama_base_url(input: Option<String>) -> Result<String, String> {
    let raw = input
        .unwrap_or_else(|| "http://127.0.0.1:11434".to_string())
        .trim()
        .trim_end_matches('/')
        .to_string();
    let candidate = if raw.is_empty() {
        "http://127.0.0.1:11434".to_string()
    } else {
        raw
    };
    if !(candidate.starts_with("http://") || candidate.starts_with("https://")) {
        return Err("Ollama URL must start with http:// or https://".to_string());
    }
    if candidate.contains("169.254.169.254") || candidate.contains("metadata.google.internal") {
        return Err("Disallowed Ollama host address".to_string());
    }
    Ok(candidate)
}

#[tauri::command]
async fn ollama_detect_models(base_url: Option<String>) -> Result<OllamaDetectDto, String> {
    let resolved = validate_ollama_base_url(base_url)?;
    let client = Client::builder()
        .timeout(std::time::Duration::from_secs(4))
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {e}"))?;

    let mut urls_to_try = vec![resolved.clone()];
    if resolved == "http://127.0.0.1:11434" {
        urls_to_try.push("http://localhost:11434".to_string());
    }

    let mut last_err = String::from("Ollama did not respond.");
    for url in urls_to_try {
        let endpoint = format!("{url}/api/tags");
        match client.get(&endpoint).send().await {
            Ok(resp) if resp.status().is_success() => {
                let body: serde_json::Value = resp
                    .json()
                    .await
                    .unwrap_or_else(|_| serde_json::json!({ "models": [] }));
                let mut models = Vec::new();
                if let Some(arr) = body.get("models").and_then(|v| v.as_array()) {
                    for item in arr {
                        let name = item
                            .get("name")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .trim()
                            .to_string();
                        if name.is_empty() {
                            continue;
                        }
                        let size = item.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
                        let details = item.get("details");
                        let parameter_size = details
                            .and_then(|d| d.get("parameter_size"))
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string());
                        let family = details
                            .and_then(|d| d.get("family"))
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string());
                        let modified_at = item
                            .get("modified_at")
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string());
                        models.push(OllamaModelDto {
                            name,
                            size,
                            parameter_size,
                            family,
                            modified_at,
                        });
                    }
                }
                return Ok(OllamaDetectDto {
                    connected: true,
                    base_url: url,
                    models,
                    error: None,
                });
            }
            Ok(resp) => {
                last_err = format!("Ollama returned HTTP {}", resp.status().as_u16());
            }
            Err(e) => {
                last_err = format!("Could not reach Ollama at {url}: {e}");
            }
        }
    }

    Ok(OllamaDetectDto {
        connected: false,
        base_url: resolved,
        models: Vec::new(),
        error: Some(last_err),
    })
}

#[tauri::command]
async fn ollama_chat(
    base_url: Option<String>,
    model: String,
    system_prompt: String,
    user_prompt: String,
) -> Result<String, String> {
    let resolved = validate_ollama_base_url(base_url)?;
    let clean_model = model.trim();
    if clean_model.is_empty() || clean_model.len() > 120 {
        return Err("Invalid Ollama model name.".to_string());
    }

    let client = Client::builder()
        .timeout(std::time::Duration::from_secs(35))
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {e}"))?;

    let payload = serde_json::json!({
        "model": clean_model,
        "stream": false,
        "format": "json",
        "messages": [
            { "role": "system", "content": system_prompt },
            { "role": "user", "content": user_prompt }
        ]
    });

    let endpoint = format!("{resolved}/api/chat");
    let resp = client
        .post(&endpoint)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Failed to reach Ollama at {resolved}: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Ollama returned HTTP {} for model '{clean_model}'. Make sure the model is pulled.",
            resp.status().as_u16()
        ));
    }

    let body: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Invalid JSON from Ollama: {e}"))?;

    let content = body
        .get("message")
        .and_then(|m| m.get("content"))
        .and_then(|c| c.as_str())
        .unwrap_or("{}")
        .to_string();

    Ok(content)
}

fn decode_base64_audio(input: &str) -> Vec<u8> {
    let mut out = Vec::with_capacity((input.len() * 3) / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;
    for b in input.bytes() {
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' | b'-' => 62,
            b'/' | b'_' => 63,
            b'=' => break,
            _ => continue,
        };
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xff) as u8);
        }
    }
    out
}

fn sanitize_voice_transcript(raw: &str) -> String {
    let single_quote = 39u8 as char;
    let collapsed = raw
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let cleaned = collapsed
        .trim()
        .trim_matches(|c: char| c == '"' || c == single_quote)
        .trim()
        .to_string();
    let lower = cleaned.to_ascii_lowercase();
    if lower.is_empty()
        || lower == "[silence]"
        || lower == "(silence)"
        || lower == "silence"
        || lower == "[no speech]"
        || lower == "(no speech)"
        || lower == "no speech"
        || lower == "[music]"
        || lower == "(music)"
        || lower == "[inaudible]"
        || lower == "(inaudible)"
        || lower == "none"
        || lower == "n/a"
    {
        return String::new();
    }
    cleaned
}

fn extract_gemini_interaction_text(body: &serde_json::Value) -> String {
    if let Some(text) = body.get("output_text").and_then(|v| v.as_str()) {
        if !text.trim().is_empty() {
            return text.to_string();
        }
    }
    if let Some(outputs) = body.get("outputs").and_then(|v| v.as_array()) {
        let parts: Vec<&str> = outputs
            .iter()
            .filter_map(|item| item.get("text").and_then(|t| t.as_str()))
            .collect();
        if !parts.is_empty() {
            return parts.join(" ");
        }
    }
    String::new()
}

fn validate_voice_http_url(raw: &str) -> Result<String, String> {
    let candidate = raw.trim().trim_end_matches('/').to_string();
    if !(candidate.starts_with("http://") || candidate.starts_with("https://")) {
        return Err("Voice transcription URL must start with http:// or https://".to_string());
    }
    if candidate.contains("169.254.169.254") || candidate.contains("metadata.google.internal") {
        return Err("Disallowed voice transcription host address".to_string());
    }
    Ok(candidate)
}

#[tauri::command]
async fn transcribe_voice_audio(
    audio_base64: String,
    mime_type: Option<String>,
    language: Option<String>,
    hosted_url: Option<String>,
) -> Result<String, String> {
    let clean_b64 = audio_base64
        .trim()
        .split_once(",")
        .map(|(_, rhs)| rhs)
        .unwrap_or_else(|| audio_base64.trim())
        .to_string();

    if clean_b64.len() < 40 {
        return Ok(String::new());
    }
    if clean_b64.len() > 6_000_000 {
        return Err("Audio clip is too large for voice command transcription.".to_string());
    }

    let raw_mime = mime_type.unwrap_or_else(|| "audio/webm".to_string());
    let clean_mime = raw_mime
        .split(';')
        .next()
        .unwrap_or("audio/webm")
        .trim()
        .to_string();
    let clean_mime = if clean_mime.is_empty() {
        "audio/webm".to_string()
    } else {
        clean_mime
    };
    let lang = language
        .unwrap_or_else(|| "en-US".to_string())
        .trim()
        .to_string();
    let lang = if lang.is_empty() {
        "en-US".to_string()
    } else {
        lang
    };

    let client = Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {e}"))?;

    // 1) Offline Local Whisper Server (when CLOUDPLAY_WHISPER_URL is configured, e.g. http://127.0.0.1:8178/inference)
    if let Ok(whisper_env) = std::env::var("CLOUDPLAY_WHISPER_URL") {
        if !whisper_env.trim().is_empty() {
            let whisper_url = validate_voice_http_url(&whisper_env)?;
            let audio_bytes = decode_base64_audio(&clean_b64);
            if audio_bytes.is_empty() {
                return Ok(String::new());
            }
            let ext = if clean_mime.contains("mp4") || clean_mime.contains("m4a") {
                "m4a"
            } else if clean_mime.contains("ogg") {
                "ogg"
            } else if clean_mime.contains("wav") {
                "wav"
            } else {
                "webm"
            };
            let boundary = "----CloudPlayVoiceBoundary7MA4YWxkTrZu0gW";
            const CRLF: &[u8] = &[13, 10];
            let mut body: Vec<u8> = Vec::with_capacity(audio_bytes.len() + 512);

            body.extend_from_slice(format!("--{boundary}").as_bytes());
            body.extend_from_slice(CRLF);
            body.extend_from_slice(
                format!(
                    "Content-Disposition: form-data; name={q}file{q}; filename={q}voice.{ext}{q}",
                    q = '"'
                )
                .as_bytes(),
            );
            body.extend_from_slice(CRLF);
            body.extend_from_slice(format!("Content-Type: {clean_mime}").as_bytes());
            body.extend_from_slice(CRLF);
            body.extend_from_slice(CRLF);
            body.extend_from_slice(&audio_bytes);
            body.extend_from_slice(CRLF);

            // response_format = json
            body.extend_from_slice(format!("--{boundary}").as_bytes());
            body.extend_from_slice(CRLF);
            body.extend_from_slice(
                format!("Content-Disposition: form-data; name={q}response_format{q}", q = '"').as_bytes(),
            );
            body.extend_from_slice(CRLF);
            body.extend_from_slice(CRLF);
            body.extend_from_slice(b"json");
            body.extend_from_slice(CRLF);

            // OpenAI-compatible Whisper servers require a model field
            if whisper_url.contains("/audio/transcriptions") {
                let model = std::env::var("CLOUDPLAY_WHISPER_MODEL")
                    .ok()
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or_else(|| "whisper-1".to_string());
                body.extend_from_slice(format!("--{boundary}").as_bytes());
                body.extend_from_slice(CRLF);
                body.extend_from_slice(
                    format!("Content-Disposition: form-data; name={q}model{q}", q = '"').as_bytes(),
                );
                body.extend_from_slice(CRLF);
                body.extend_from_slice(CRLF);
                body.extend_from_slice(model.as_bytes());
                body.extend_from_slice(CRLF);
            }

            if let Some(iso_lang) = lang.split('-').next() {
                if iso_lang.len() == 2 {
                    body.extend_from_slice(format!("--{boundary}").as_bytes());
                    body.extend_from_slice(CRLF);
                    body.extend_from_slice(
                        format!("Content-Disposition: form-data; name={q}language{q}", q = '"')
                            .as_bytes(),
                    );
                    body.extend_from_slice(CRLF);
                    body.extend_from_slice(CRLF);
                    body.extend_from_slice(iso_lang.to_ascii_lowercase().as_bytes());
                    body.extend_from_slice(CRLF);
                }
            }

            body.extend_from_slice(format!("--{boundary}--").as_bytes());
            body.extend_from_slice(CRLF);

            let resp = client
                .post(&whisper_url)
                .header(
                    "Content-Type",
                    format!("multipart/form-data; boundary={boundary}"),
                )
                .body(body)
                .send()
                .await
                .map_err(|e| format!("Failed to reach local Whisper server: {e}"))?;

            if !resp.status().is_success() {
                return Err(format!(
                    "Local Whisper server returned HTTP {}",
                    resp.status().as_u16()
                ));
            }
            let text_body = resp
                .text()
                .await
                .map_err(|e| format!("Failed to read Whisper response: {e}"))?;
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&text_body) {
                let raw = json
                    .get("text")
                    .or_else(|| json.get("transcript"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                return Ok(sanitize_voice_transcript(raw));
            }
            return Ok(sanitize_voice_transcript(&text_body));
        }
    }

    // 2) Direct Gemini Speech Transcription from Rust (when GEMINI_API_KEY env var is set)
    if let Ok(api_key) = std::env::var("GEMINI_API_KEY") {
        let key = api_key.trim().to_string();
        if !key.is_empty() {
            let prompt = format!(
                "Transcribe this spoken music-player voice command in {lang}. Audio may be quiet or from a far-field webcam microphone—transcribe faint human speech accurately. Common commands: play, pause, stop, next, skip, previous, back, forward, fade out, fade in, shuffle on/off, loop one/all/off/forever, play entire album, play title track, exclude from queue, genre ambient/techno/house/new age/electronica/all genres, snap left/right/top/bottom, unsnap, glass mode, compact mode, split mode, classic mode, search for <query>. Output ONLY the exact spoken words as plain text with no quotes, timestamps, explanations, or commentary. If there is only silence, music, or background noise with no human speech, output an empty string."
            );
            let payload = serde_json::json!({
                "model": "gemini-3.5-transcribe",
                "input": [
                    {
                        "type": "audio",
                        "data": clean_b64,
                        "mime_type": clean_mime
                    },
                    {
                        "type": "text",
                        "text": prompt
                    }
                ],
                "store": false
            });

            let resp = client
                .post("https://generativelanguage.googleapis.com/v1beta/interactions")
                .header("x-goog-api-key", &key)
                .header("User-Agent", "aistudio-build")
                .json(&payload)
                .send()
                .await
                .map_err(|e| format!("Failed to reach Gemini transcription API: {e}"))?;

            let status = resp.status();
            if status.as_u16() == 429 {
                return Err("RATE_LIMITED: Voice transcription rate limited.".to_string());
            }
            if !status.is_success() {
                return Err(format!(
                    "Gemini transcription returned HTTP {}",
                    status.as_u16()
                ));
            }

            let body: serde_json::Value = resp
                .json()
                .await
                .map_err(|e| format!("Invalid JSON from Gemini transcription: {e}"))?;
            let raw = extract_gemini_interaction_text(&body);
            return Ok(sanitize_voice_transcript(&raw));
        }
    }

    // 3) Hosted CloudPlay API via native Rust reqwest (only when a public API URL is configured; skips auth-gated AI Studio preview URLs)
    let env_base = std::env::var("CLOUDPLAY_API_BASE_URL").ok().filter(|s| !s.trim().is_empty());
    let candidate_hosted = env_base.or_else(|| {
        hosted_url.filter(|s| {
            let t = s.trim();
            !t.is_empty() && !t.contains("ais-dev-")
        })
    });

    if let Some(target_raw) = candidate_hosted {
        if let Ok(validated) = validate_voice_http_url(&target_raw) {
            let endpoint = if validated.ends_with("/api/voice/transcribe") {
                validated
            } else {
                format!("{validated}/api/voice/transcribe")
            };

            let payload = serde_json::json!({
                "audioBase64": clean_b64,
                "mimeType": clean_mime,
                "language": lang
            });

            if let Ok(resp) = client
                .post(&endpoint)
                .header("Accept", "application/json")
                .json(&payload)
                .send()
                .await
            {
                let status = resp.status();
                if status.as_u16() == 429 {
                    return Err("RATE_LIMITED: Voice transcription rate limited.".to_string());
                }
                if let Ok(body_text) = resp.text().await {
                    let trimmed = body_text.trim();
                    if !trimmed.starts_with('<') {
                        if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(trimmed) {
                            if status.is_success() {
                                let transcript = parsed
                                    .get("transcript")
                                    .and_then(|v| v.as_str())
                                    .unwrap_or("");
                                return Ok(sanitize_voice_transcript(transcript));
                            }
                        }
                    }
                }
            }
        }
    }

    // 4) Zero-config Offline Native Windows Speech Recognition (System.Speech.Recognition on 16kHz PCM WAV)
    #[cfg(target_os = "windows")]
    {
        if clean_mime.contains("wav") {
            let wav_bytes = decode_base64_audio(&clean_b64);
            if wav_bytes.len() > 44 {
                let text = tokio::task::spawn_blocking(move || transcribe_wav_windows_offline(&wav_bytes))
                    .await
                    .map_err(|e| format!("Windows speech task failed: {e}"))??;
                return Ok(sanitize_voice_transcript(&text));
            }
            return Ok(String::new());
        }
    }

    Err("No desktop voice backend available. Rebuild with Windows Speech support or set CLOUDPLAY_WHISPER_URL / GEMINI_API_KEY.".to_string())
}

#[cfg(target_os = "windows")]
fn transcribe_wav_windows_offline(wav_bytes: &[u8]) -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    use std::time::{SystemTime, UNIX_EPOCH};

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let wav_path = std::env::temp_dir().join(format!(
        "cloudplay_voice_{}_{}.wav",
        std::process::id(),
        stamp
    ));

    std::fs::write(&wav_path, wav_bytes)
        .map_err(|e| format!("Failed to stage voice WAV clip: {e}"))?;

    let ps_script = concat!(
        "Add-Type -AssemblyName System.Speech; ",
        "$p = $env:CLOUDPLAY_WAV_PATH; ",
        "$e = New-Object System.Speech.Recognition.SpeechRecognitionEngine; ",
        "$cmds = New-Object System.Speech.Recognition.Choices(",
        "'play','pause','stop','resume','next','skip','previous','back','forward','rewind',",
        "'fade out','fade in','fade to next','crossfade',",
        "'shuffle','shuffle on','shuffle off','in order','linear mode',",
        "'loop','loop one','loop all','loop off','loop forever','repeat one','repeat all','repeat off',",
        "'play entire album','play full album','play title track','title track only','queue album',",
        "'exclude from queue','exclude this song','exclude current artist','clear exclusions','clear queue',",
        "'all genres','genre ambient','genre ambience','genre new age','genre electronica','genre techno','genre house','genre deep house','genre electronic','genre jazz','genre rock','genre classical','genre hip hop','genre chill',",
        "'snap left','snap right','snap top','snap bottom','unsnap','center window',",
        "'glass mode','glass on','glass off','compact mode','split mode','classic mode','full ui','dual hud','work mode','play mode',",
        "'volume up','volume down','mute','unmute','clear search'",
        "); ",
        "$gb = New-Object System.Speech.Recognition.GrammarBuilder($cmds); ",
        "$cmdGrammar = New-Object System.Speech.Recognition.Grammar($gb); ",
        "$cmdGrammar.Priority = 10; ",
        "$cmdGrammar.Weight = 1.0; ",
        "$dictGrammar = New-Object System.Speech.Recognition.DictationGrammar; ",
        "$dictGrammar.Weight = 0.65; ",
        "$e.LoadGrammar($cmdGrammar); ",
        "$e.LoadGrammar($dictGrammar); ",
        "$e.SetInputToWaveFile($p); ",
        "$parts = @(); ",
        "$r = $e.Recognize([TimeSpan]::FromSeconds(5)); ",
        "if ($null -ne $r -and $r.Text) { $parts += $r.Text } ",
        "$e.Dispose(); ",
        "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ",
        "Write-Output ($parts -join ' ')"
    );

    let output = std::process::Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps_script])
        .env("CLOUDPLAY_WAV_PATH", &wav_path)
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    let _ = std::fs::remove_file(&wav_path);

    let out = output.map_err(|e| format!("Windows Speech Recognition could not start: {e}"))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        if stderr.is_empty() {
            return Err("Windows offline Speech Recognition is not enabled on this PC.".to_string());
        }
        return Err(format!("Windows Speech Recognition error: {stderr}"));
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

#[tauri::command]
fn snap_window_edge(window: tauri::WebviewWindow, edge: String) -> Result<(), String> {
    #[cfg(not(desktop))]
    {
        let _ = (window, edge);
        return Ok(());
    }
    #[cfg(desktop)]
    {
    let monitor = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "No active monitor found".to_string())?;
    let pos = window.outer_position().map_err(|e| e.to_string())?;
    let size = window.outer_size().map_err(|e| e.to_string())?;
    let m_pos = monitor.position();
    let m_size = monitor.size();

    let min_x = m_pos.x;
    let min_y = m_pos.y;
    let max_x = min_x + (m_size.width as i32 - size.width as i32).max(0);
    let max_y = min_y + (m_size.height as i32 - size.height as i32).max(0);

    let mut target_x = pos.x.clamp(min_x, max_x);
    let mut target_y = pos.y.clamp(min_y, max_y);

    match edge.as_str() {
        "left" => target_x = min_x,
        "right" => target_x = max_x,
        "top" => target_y = min_y,
        "bottom" => target_y = max_y,
        "none" => {
            target_x = min_x + ((m_size.width as i32 - size.width as i32).max(0) / 2);
            target_y = min_y + ((m_size.height as i32 - size.height as i32).max(0) / 2);
        }
        _ => {}
    }

    let _ = window.set_position(tauri::Position::Physical(tauri::PhysicalPosition::new(
        target_x, target_y,
    )));
    Ok(())
    }
}

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct SystemWindowDto {
    id: String,
    title: String,
    app_name: String,
    category: String,
    executable_path: Option<String>,
    pid: Option<u32>,
    is_open: bool,
}

fn classify_app_category(name: &str, title: &str) -> String {
    let lower = format!("{} {}", name, title).to_lowercase();
    if lower.contains("fazer") || lower.contains("cloudplay") || lower.contains("faze") {
        return "faze".to_string();
    }
    if lower.contains("chrome")
        || lower.contains("msedge")
        || lower.contains("edge")
        || lower.contains("firefox")
        || lower.contains("safari")
        || lower.contains("brave")
        || lower.contains("opera")
        || lower.contains("arc")
        || lower.contains("vivaldi")
    {
        return "browser".to_string();
    }
    if lower.contains("steam")
        || lower.contains("epic")
        || lower.contains("riot")
        || lower.contains("valorant")
        || lower.contains("fortnite")
        || lower.contains("minecraft")
        || lower.contains("roblox")
        || lower.contains("league")
        || lower.contains("xbox")
        || lower.contains("game")
        || lower.contains("retroarch")
        || lower.contains("obs")
    {
        return "game".to_string();
    }
    "app".to_string()
}

#[tauri::command]
fn list_system_windows() -> Result<Vec<SystemWindowDto>, String> {
    let mut results: Vec<SystemWindowDto> = Vec::new();
    #[cfg(target_os = "windows")]
    {
        let script = "Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } | Select-Object Id, ProcessName, MainWindowTitle, Path | ConvertTo-Json -Compress";
        if let Ok(output) = std::process::Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", script])
            .output()
        {
            if let Ok(stdout) = String::from_utf8(output.stdout) {
                let trimmed = stdout.trim();
                if let Ok(val) = serde_json::from_str::<serde_json::Value>(trimmed) {
                    let items: Vec<&serde_json::Value> = match &val {
                        serde_json::Value::Array(arr) => arr.iter().collect(),
                        serde_json::Value::Object(_) => vec![&val],
                        _ => vec![],
                    };
                    for item in items {
                        let pid = item.get("Id").and_then(|v| v.as_u64()).map(|v| v as u32);
                        let proc_name = item
                            .get("ProcessName")
                            .and_then(|v| v.as_str())
                            .unwrap_or("App")
                            .to_string();
                        let title = item
                            .get("MainWindowTitle")
                            .and_then(|v| v.as_str())
                            .unwrap_or(&proc_name)
                            .to_string();
                        let path = item
                            .get("Path")
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string());
                        let category = classify_app_category(&proc_name, &title);
                        results.push(SystemWindowDto {
                            id: format!("win-{}-{}", pid.unwrap_or(0), proc_name),
                            title,
                            app_name: proc_name,
                            category,
                            executable_path: path,
                            pid,
                            is_open: true,
                        });
                    }
                }
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        let script = r#"tell application "System Events" to get {name, unix id} of every application process whose background only is false"#;
        if let Ok(output) = std::process::Command::new("osascript")
            .args(["-e", script])
            .output()
        {
            if let Ok(stdout) = String::from_utf8(output.stdout) {
                let parts: Vec<&str> = stdout.trim().split(", ").collect();
                let half = parts.len() / 2;
                for i in 0..half {
                    let app_name = parts[i].trim().to_string();
                    let pid = parts.get(i + half).and_then(|s| s.trim().parse::<u32>().ok());
                    if app_name.is_empty() {
                        continue;
                    }
                    let category = classify_app_category(&app_name, &app_name);
                    results.push(SystemWindowDto {
                        id: format!("mac-{}-{}", pid.unwrap_or(0), app_name),
                        title: app_name.clone(),
                        app_name,
                        category,
                        executable_path: None,
                        pid,
                        is_open: true,
                    });
                }
            }
        }
    }
    Ok(results)
}

#[tauri::command]
fn browse_system_apps() -> Result<Vec<SystemWindowDto>, String> {
    let mut results: Vec<SystemWindowDto> = Vec::new();
    #[cfg(target_os = "macos")]
    {
        for dir in ["/Applications", "/System/Applications"] {
            if let Ok(entries) = std::fs::read_dir(dir) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    if path.extension().and_then(|e| e.to_str()) == Some("app") {
                        let name = path
                            .file_stem()
                            .and_then(|s| s.to_str())
                            .unwrap_or("App")
                            .to_string();
                        let category = classify_app_category(&name, &name);
                        results.push(SystemWindowDto {
                            id: format!("mac-app-{}", name),
                            title: name.clone(),
                            app_name: name,
                            category,
                            executable_path: Some(path.to_string_lossy().to_string()),
                            pid: None,
                            is_open: false,
                        });
                    }
                }
            }
        }
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-ChildItem -Path "$env:ProgramDataMicrosoftWindowsStart MenuPrograms","$env:APPDATAMicrosoftWindowsStart MenuPrograms" -Filter *.lnk -Recurse -ErrorAction SilentlyContinue | Select-Object -First 80 BaseName, FullName | ConvertTo-Json -Compress"#;
        if let Ok(output) = std::process::Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", script])
            .output()
        {
            if let Ok(stdout) = String::from_utf8(output.stdout) {
                if let Ok(val) = serde_json::from_str::<serde_json::Value>(stdout.trim()) {
                    let items: Vec<&serde_json::Value> = match &val {
                        serde_json::Value::Array(arr) => arr.iter().collect(),
                        serde_json::Value::Object(_) => vec![&val],
                        _ => vec![],
                    };
                    for item in items {
                        let name = item
                            .get("BaseName")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        let full = item
                            .get("FullName")
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string());
                        if name.is_empty() || name.to_lowercase().contains("uninstall") {
                            continue;
                        }
                        let category = classify_app_category(&name, &name);
                        results.push(SystemWindowDto {
                            id: format!("win-app-{}", name),
                            title: name.clone(),
                            app_name: name,
                            category,
                            executable_path: full,
                            pid: None,
                            is_open: false,
                        });
                    }
                }
            }
        }
    }
    results.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()));
    results.dedup_by(|a, b| a.title.eq_ignore_ascii_case(&b.title));
    Ok(results)
}

#[tauri::command]
fn launch_or_focus_app(
    app_name: String,
    executable_path: Option<String>,
    pid: Option<u32>,
) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        if let Some(target_pid) = pid {
            let _ = std::process::Command::new("powershell")
                .args([
                    "-NoProfile",
                    "-NonInteractive",
                    "-Command",
                    "$ws = New-Object -ComObject WScript.Shell; $ws.AppActivate([int]$env:FAZER_TARGET_PID)",
                ])
                .env("FAZER_TARGET_PID", target_pid.to_string())
                .spawn();
            return Ok(());
        }
        if let Some(path) = executable_path {
            if !path.is_empty() && std::path::Path::new(&path).exists() {
                std::process::Command::new("cmd")
                    .args(["/C", "start", "", &path])
                    .spawn()
                    .map_err(|e| format!("Failed to launch app: {e}"))?;
                return Ok(());
            }
        }
        let clean = app_name.trim();
        if !clean.is_empty()
            && clean
                .chars()
                .all(|c| c.is_alphanumeric() || c == ' ' || c == '-' || c == '_' || c == '.')
        {
            let _ = std::process::Command::new("cmd")
                .args(["/C", "start", "", clean])
                .spawn();
        }
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        let _ = pid;
        if let Some(path) = executable_path {
            if !path.is_empty() && std::path::Path::new(&path).exists() {
                std::process::Command::new("open")
                    .arg(&path)
                    .spawn()
                    .map_err(|e| format!("Failed to open app: {e}"))?;
                return Ok(());
            }
        }
        let clean = app_name.trim();
        if !clean.is_empty() {
            std::process::Command::new("open")
                .args(["-a", clean])
                .spawn()
                .map_err(|e| format!("Failed to open app: {e}"))?;
        }
        return Ok(());
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let _ = (app_name, executable_path, pid);
        Ok(())
    }
}

#[tauri::command]
fn sync_taskbar_transport(
    window: tauri::WebviewWindow,
    playing: bool,
    muted: Option<bool>,
    current_time: Option<f64>,
    duration: Option<f64>,
    title: String,
    artist: String,
) -> Result<(), String> {
    taskbar::update_taskbar_controls(
        &window,
        playing,
        muted.unwrap_or(false),
        current_time.unwrap_or(0.0),
        duration.unwrap_or(0.0),
        &title,
        &artist,
    );
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let vault = Arc::new(TokenVault::new());
    let state = AppState {
        vault: vault.clone(),
        loopback: RwLock::new(None),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(state)
        .setup(move |app| {
            let handle = app.handle().clone();
            let vault_clone = vault.clone();
            if let Some(main_win) = app.get_webview_window("main") {
                taskbar::init_taskbar_controls(&main_win);
            }
            tauri::async_runtime::spawn(async move {
                if let Ok(lb) = start_loopback_server(vault_clone).await {
                    let st = handle.state::<AppState>();
                    *st.loopback.write().await = Some(lb);
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_loopback_stream_url,
            compute_track_match_key,
            record_listening_history,
            set_chameleon_window,
            set_glass_interactive_rects,
            set_cursor_pass_through,
            open_external_url,
            reveal_in_file_manager,
            get_cloudplay_artwork_dir,
            save_cloudplay_artwork,
            load_cloudplay_artwork,
            crawl_local_folder_image,
            close_app_window,
            snap_window_edge,
            list_system_windows,
            browse_system_apps,
            launch_or_focus_app,
            sync_taskbar_transport,
            ollama_detect_models,
            ollama_chat,
            transcribe_voice_audio
        ])
        .run(tauri::generate_context!())
        .expect("error running CloudPlay desktop application");
}
