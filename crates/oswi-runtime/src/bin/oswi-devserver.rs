use axum::extract::{Query, State};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode, header};
use axum::response::sse::{KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use futures::StreamExt;
use oswi_runtime::App;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::path::PathBuf;
use tokio_stream::wrappers::BroadcastStream;
use tower_http::cors::CorsLayer;

fn origin() -> String {
    std::env::var("OSWI_DEV_ORIGIN").unwrap_or_else(|_| "http://localhost:1420".into())
}

#[derive(Clone)]
struct Shared {
    app: App,
    token: String,
}

fn allowed(shared: &Shared, headers: &HeaderMap, token: Option<&str>) -> bool {
    let origin_ok = headers
        .get(header::ORIGIN)
        .is_none_or(|o| o.to_str().is_ok_and(|o| o == origin()));
    let host_ok = headers
        .get(header::HOST)
        .and_then(|h| h.to_str().ok())
        .is_some_and(|h| h.starts_with("127.0.0.1:") || h.starts_with("localhost:"));
    origin_ok && host_ok && token == Some(shared.token.as_str())
}

async fn rpc(
    State(shared): State<Shared>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> Response {
    let token = headers.get("x-oswi-token").and_then(|v| v.to_str().ok());
    if !allowed(&shared, &headers, token) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    let method = body["method"].as_str().unwrap_or_default();
    match shared.app.dispatch(method, body["params"].clone()).await {
        Ok(result) => Json(json!({ "result": result })).into_response(),
        Err(error) => Json(json!({ "error": format!("{error:#}") })).into_response(),
    }
}

async fn events(
    State(shared): State<Shared>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
) -> Response {
    if !allowed(&shared, &headers, query.get("token").map(String::as_str)) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    let stream = BroadcastStream::new(shared.app.engine.store.subscribe()).map(|update| {
        let event = axum::response::sse::Event::default();
        match update {
            Ok(update) => event.json_data(update),
            Err(_) => event.json_data(json!({ "kind": "resync" })),
        }
    });
    Sse::new(stream)
        .keep_alive(KeepAlive::default())
        .into_response()
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info,sqlx=warn".into()),
        )
        .init();
    let token = std::env::var("OSWI_DEV_TOKEN")
        .map_err(|_| anyhow::anyhow!("set OSWI_DEV_TOKEN to any secret string"))?;
    anyhow::ensure!(
        token.len() >= 12,
        "OSWI_DEV_TOKEN must be at least 12 characters"
    );
    let data_dir = std::env::var_os("OSWI_DATA_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| ".oswi-dev".into());
    std::fs::create_dir_all(&data_dir)?;
    let app = App::boot(&std::fs::canonicalize(data_dir)?).await?;
    let shared = Shared {
        app: app.clone(),
        token,
    };
    let cors = CorsLayer::new()
        .allow_origin(HeaderValue::from_str(&origin())?)
        .allow_methods([Method::GET, Method::POST])
        .allow_headers([
            header::CONTENT_TYPE,
            header::HeaderName::from_static("x-oswi-token"),
        ]);
    let router = Router::new()
        .route(
            "/rpc",
            post(rpc).layer(axum::extract::DefaultBodyLimit::max(96 * 1024 * 1024)),
        )
        .route("/events", get(events))
        .layer(cors)
        .with_state(shared);
    let port = std::env::var("OSWI_DEV_PORT").unwrap_or_else(|_| "4317".into());
    let listener = tokio::net::TcpListener::bind(format!("127.0.0.1:{port}")).await?;
    tracing::info!("development server on http://127.0.0.1:{port}");
    tokio::select! {
        result = axum::serve(listener, router) => result?,
        _ = tokio::signal::ctrl_c() => {}
    }
    app.shutdown().await;
    Ok(())
}
