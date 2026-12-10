mod auth;
mod history;
mod loopback;

use std::sync::Arc;
use tauri::{AppHandle, Manager, State};
use tokio::sync::RwLock;

use auth::TokenVault;
use history::{append_history_record, HistoryRecord};
use loopback::{start_loopback_server, LoopbackHandle};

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
) -> Result<(), String> {
    if enabled {
        let _ = window.set_decorations(false);
        let _ = window.set_shadow(false);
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
        let _ = window.set_ignore_cursor_events(click_through);
    } else {
        let _ = window.set_always_on_top(false);
        let _ = window.set_always_on_bottom(false);
        let _ = window.set_decorations(true);
        let _ = window.set_shadow(true);
        let _ = window.set_ignore_cursor_events(false);
    }
    Ok(())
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
            open_external_url,
            close_app_window
        ])
        .run(tauri::generate_context!())
        .expect("error running CloudPlay desktop application");
}
