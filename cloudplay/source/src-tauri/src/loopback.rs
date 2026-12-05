use std::net::SocketAddr;
use std::sync::Arc;

use axum::{
    body::Body,
    extract::{Path, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::get,
    Router,
};
use rand::Rng;
use reqwest::Client;

use crate::auth::TokenVault;

#[derive(Clone)]
pub struct LoopbackState {
    pub secret: String,
    pub client: Client,
    pub vault: Arc<TokenVault>,
}

pub struct LoopbackHandle {
    pub port: u16,
    pub secret: String,
}

impl LoopbackHandle {
    pub fn stream_url(&self, source: &str, track_id: &str) -> String {
        format!(
            "http://127.0.0.1:{}/stream/{}/{}/{}",
            self.port, self.secret, source, track_id
        )
    }
}

pub async fn start_loopback_server(vault: Arc<TokenVault>) -> Result<LoopbackHandle, String> {
    let secret: String = rand::rng()
        .sample_iter(&rand::distr::Alphanumeric)
        .take(32)
        .map(char::from)
        .collect();

    let state = LoopbackState {
        secret: secret.clone(),
        client: Client::new(),
        vault,
    };

    let app = Router::new()
        .route("/stream/{secret}/{source}/{id}", get(proxy_stream))
        .with_state(state);

    // Ephemeral port on loopback only (never exposed on LAN)
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Failed to bind loopback port: {e}"))?;
    let addr: SocketAddr = listener
        .local_addr()
        .map_err(|e| format!("Failed to inspect loopback address: {e}"))?;

    tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });

    Ok(LoopbackHandle {
        port: addr.port(),
        secret,
    })
}

async fn proxy_stream(
    Path((secret, source, id)): Path<(String, String, String)>,
    headers: HeaderMap,
    State(state): State<LoopbackState>,
) -> Response {
    if secret != state.secret {
        return (StatusCode::FORBIDDEN, "Invalid loopback session token").into_response();
    }

    // Resolve upstream URL & inject OAuth Authorization header via mutex-guarded TokenVault
    let (upstream_url, auth_header) = match state.vault.resolve_upstream(&source, &id).await {
        Ok(pair) => pair,
        Err(err) => return (StatusCode::BAD_GATEWAY, err).into_response(),
    };

    let mut req = state.client.get(&upstream_url);
    if let Some(bearer) = auth_header {
        req = req.header(header::AUTHORIZATION, bearer);
    }

    // Forward HTTP Range header so seeking works smoothly across Windows, macOS, and Android
    if let Some(range) = headers.get(header::RANGE) {
        if let Ok(val) = range.to_str() {
            req = req.header(header::RANGE, val);
        }
    }

    let upstream = match req.send().await {
        Ok(resp) => resp,
        Err(err) => return (StatusCode::BAD_GATEWAY, format!("Upstream error: {err}")).into_response(),
    };

    let status = StatusCode::from_u16(upstream.status().as_u16()).unwrap_or(StatusCode::OK);
    let mut builder = Response::builder()
        .status(status)
        // Mandatory CORS header so Web Audio AnalyserNode never outputs silence
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::ACCESS_CONTROL_EXPOSE_HEADERS, "Content-Range, Content-Length, Accept-Ranges");

    for key in [
        header::CONTENT_TYPE,
        header::CONTENT_LENGTH,
        header::CONTENT_RANGE,
        header::ACCEPT_RANGES,
    ] {
        if let Some(v) = upstream.headers().get(&key) {
            builder = builder.header(key, v);
        }
    }

    let stream = upstream.bytes_stream();
    builder
        .body(Body::from_stream(stream))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}
