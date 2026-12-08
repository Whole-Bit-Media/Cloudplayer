use std::collections::HashMap;
use tokio::sync::Mutex;

const SERVICE_NAME: &str = "com.wholebitmedia.cloudplay";

/// Keeps OAuth tokens strictly in the OS keychain and serializes refreshes behind
/// a single tokio::sync::Mutex per provider (critical for SoundCloud single-use refresh tokens).
pub struct TokenVault {
    refresh_locks: Mutex<HashMap<String, std::sync::Arc<Mutex<()>>>>,
}

impl TokenVault {
    pub fn new() -> Self {
        Self {
            refresh_locks: Mutex::new(HashMap::new()),
        }
    }

    #[allow(dead_code)]
    pub fn save_secret(&self, account: &str, secret: &str) -> Result<(), String> {
        let entry = keyring::Entry::new(SERVICE_NAME, account).map_err(|e| e.to_string())?;
        entry.set_password(secret).map_err(|e| e.to_string())
    }

    pub fn load_secret(&self, account: &str) -> Result<String, String> {
        let entry = keyring::Entry::new(SERVICE_NAME, account).map_err(|e| e.to_string())?;
        entry.get_password().map_err(|e| e.to_string())
    }

    async fn provider_lock(&self, provider: &str) -> std::sync::Arc<Mutex<()>> {
        let mut map = self.refresh_locks.lock().await;
        map.entry(provider.to_string())
            .or_insert_with(|| std::sync::Arc::new(Mutex::new(())))
            .clone()
    }

    pub async fn resolve_upstream(
        &self,
        source: &str,
        id: &str,
    ) -> Result<(String, Option<String>), String> {
        let lock = self.provider_lock(source).await;
        let _guard = lock.lock().await;

        match source {
            "gdrive" => {
                let access_token = self.load_secret("gdrive_access_token")?;
                let url = format!("https://www.googleapis.com/drive/v3/files/{id}?alt=media");
                Ok((url, Some(format!("Bearer {access_token}"))))
            }
            "soundcloud" => {
                let access_token = self.load_secret("soundcloud_access_token")?;
                let url = format!("https://api.soundcloud.com/tracks/{id}/stream");
                Ok((url, Some(format!("OAuth {access_token}"))))
            }
            "dropbox" => {
                let access_token = self.load_secret("dropbox_access_token")?;
                let url = format!("https://content.dropboxapi.com/2/files/download?path={id}");
                Ok((url, Some(format!("Bearer {access_token}"))))
            }
            "subsonic" | "jellyfin" | "plex" => {
                let base_url = self.load_secret(&format!("{source}_server_url"))?;
                let token = self.load_secret(&format!("{source}_api_token"))?;
                Ok((format!("{base_url}/{id}"), Some(format!("Bearer {token}"))))
            }
            other => Err(format!("Unsupported loopback source: {other}")),
        }
    }
}
