mod auth;
mod history;
mod loopback;
mod taskbar;

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Manager, State};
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

static GLASS_FLASH_GEN: AtomicU64 = AtomicU64::new(0);
static PRE_GLASS_BOUNDS: OnceLock<Mutex<Option<PreGlassWindowBounds>>> = OnceLock::new();

fn pre_glass_bounds_slot() -> &'static Mutex<Option<PreGlassWindowBounds>> {
    PRE_GLASS_BOUNDS.get_or_init(|| Mutex::new(None))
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
    flash_front: Option<bool>,
) -> Result<(), String> {
    let currently_decorated = window.is_decorated().unwrap_or(!enabled);
    let flash_gen = GLASS_FLASH_GEN.fetch_add(1, Ordering::SeqCst) + 1;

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

        let should_flash = flash_front.unwrap_or(false);
        if should_flash && layer != "top" {
            // Brief flash in front of all windows so the user sees Glass Full Screen appear before it settles behind
            let _ = window.set_always_on_bottom(false);
            let _ = window.set_always_on_top(true);
            let _ = window.show();
            let _ = window.set_focus();

            let win_clone = window.clone();
            let target_layer = layer.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(Duration::from_millis(950)).await;
                if GLASS_FLASH_GEN.load(Ordering::SeqCst) != flash_gen {
                    return;
                }
                let _ = win_clone.set_always_on_top(false);
                if target_layer == "bottom" {
                    let _ = win_clone.set_always_on_bottom(true);
                } else {
                    let _ = win_clone.set_always_on_bottom(false);
                }
            });
        } else {
            match layer.as_str() {
                "top" => {
                    let _ = window.set_always_on_bottom(false);
                    let _ = window.set_always_on_top(true);
                    if should_flash {
                        let _ = window.show();
                        let _ = window.set_focus();
                    }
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
        }

        let _ = window.set_ignore_cursor_events(click_through);
    } else {
        let _ = window.set_always_on_top(false);
        let _ = window.set_always_on_bottom(false);
        let _ = window.set_ignore_cursor_events(false);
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

#[tauri::command]
fn set_cursor_pass_through(window: tauri::WebviewWindow, ignore: bool) -> Result<(), String> {
    window
        .set_ignore_cursor_events(ignore)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Only http:// and https:// URLs are allowed".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map_err(|e| format!("Failed to open browser: {e}"))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Failed to open browser: {e}"))?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Failed to open browser: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
fn close_app_window(app: AppHandle, window: tauri::WebviewWindow) -> Result<(), String> {
    let _ = window.close();
    app.exit(0);
    Ok(())
}

#[tauri::command]
fn snap_window_edge(window: tauri::WebviewWindow, edge: String) -> Result<(), String> {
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
            set_cursor_pass_through,
            open_external_url,
            close_app_window,
            snap_window_edge,
            list_system_windows,
            browse_system_apps,
            launch_or_focus_app,
            sync_taskbar_transport
        ])
        .run(tauri::generate_context!())
        .expect("error running CloudPlay desktop application");
}
