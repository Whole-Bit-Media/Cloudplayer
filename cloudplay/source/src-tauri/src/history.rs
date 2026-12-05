use std::fs::{create_dir_all, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryRecord {
    pub played_at: String,
    pub device_id: String,
    pub track_id: String,
    pub source_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_sec: Option<u64>,
}

pub fn local_history_path(app: &AppHandle, device_id: &str) -> Result<PathBuf, String> {
    // Portable across Windows, macOS, and Android via Tauri path API
    let mut dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    dir.push("history");
    create_dir_all(&dir).map_err(|e| e.to_string())?;
    dir.push(format!("history-{device_id}.jsonl"));
    Ok(dir)
}

pub fn append_history_record(app: &AppHandle, record: &HistoryRecord) -> Result<String, String> {
    let path = local_history_path(app, &record.device_id)?;
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|e| e.to_string())?;

    let line = serde_json::to_string(record).map_err(|e| e.to_string())?;
    writeln!(file, "{line}").map_err(|e| e.to_string())?;

    // Remote Google Drive path mirrors per-device filename to avoid multi-device overwrite conflicts
    Ok(format!("CloudPlay/history/history-{}.jsonl", record.device_id))
}
