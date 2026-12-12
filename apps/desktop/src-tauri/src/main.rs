#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use oswi_runtime::{App, Update};
use serde_json::{Value, json};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};
use tokio::sync::OnceCell;
use tokio::sync::broadcast::error::RecvError;

const UPDATE_CHANNEL: &str = "oswi://update";

#[derive(Default, Clone)]
struct Backend(Arc<OnceCell<App>>);

impl Backend {
    async fn get(&self, handle: &AppHandle) -> Result<&App, String> {
        self.0
            .get_or_try_init(|| async {
                let data_dir = match std::env::var_os("OSWI_DATA_DIR") {
                    Some(dir) => PathBuf::from(dir),
                    None => handle.path().app_data_dir().map_err(|e| e.to_string())?,
                };
                let app = App::boot_native(&data_dir).await.map_err(|e| format!("{e:#}"))?;
                forward_updates(&app, handle.clone());
                Ok::<_, String>(app)
            })
            .await
    }
}

fn forward_updates(app: &App, handle: AppHandle) {
    let mut updates = app.engine.store.subscribe();
    tauri::async_runtime::spawn(async move {
        loop {
            let sent = match updates.recv().await {
                Ok(update) => handle.emit::<Update>(UPDATE_CHANNEL, update),
                Err(RecvError::Lagged(_)) => handle.emit(UPDATE_CHANNEL, json!({ "kind": "resync" })),
                Err(RecvError::Closed) => break,
            };
            if let Err(error) = sent {
                tracing::warn!(%error, "could not send an update to the window");
            }
        }
    });
}

#[tauri::command]
async fn rpc(handle: AppHandle, backend: State<'_, Backend>, method: String, params: Value) -> Result<Value, String> {
    let app = backend.get(&handle).await?;
    app.dispatch(&method, params).await.map_err(|e| format!("{e:#}"))
}

fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info,sqlx=warn".into()))
        .init();
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
            }
        }))
        .manage(Backend::default())
        .invoke_handler(tauri::generate_handler![rpc])
        .setup(|app| {
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let backend = handle.state::<Backend>().inner().clone();
                if let Err(error) = backend.get(&handle).await {
                    tracing::error!(%error, "backend failed to start");
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("failed to start OSWI")
        .run(|handle, event| {
            if let RunEvent::Exit = event {
                let backend = handle.state::<Backend>().inner().clone();
                if let Some(app) = backend.0.get() {
                    tauri::async_runtime::block_on(app.shutdown());
                }
            }
        });
}
