mod booklet;
mod build;
mod brief;
mod models;
mod shop;
mod tools;

pub use models::find as find_model;
use oswi_core::{EventPayload, Finding, ProductGraph};
use oswi_fabrication::Manifest;
use std::path::Path;
use anyhow::Result;
use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use axum::Router;
use axum::extract::{DefaultBodyLimit, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use oswi_catalog::Catalog;
use oswi_core::Role;
use oswi_storage::{Origin, Store};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, RwLock};
use uuid::Uuid;

pub use booklet::{GuideStep, booklet_job, guide_order};
pub use build::{board_of, compile_project};
pub use shop::{shopping_list, search_url, store_url};
pub use tools::definitions;

const COMPILES_PER_SESSION: u32 = 6;

#[derive(Debug, Clone)]
pub struct ToolContext {
    pub project_id: Uuid,
    pub session_id: Uuid,
    pub role: Role,
    pub task_key: Option<String>,
    pub exports: PathBuf,
}

pub fn workshop_file(exports: &Path) -> PathBuf {
    exports.with_file_name("workshop.json")
}

pub fn check_project(graph: &ProductGraph, catalog: &Catalog) -> Vec<Finding> {
    let electronic = !graph.wires.is_empty() || graph.parts.iter().any(|p| p.catalog_id.is_some());
    let mut findings = if electronic { oswi_electronics::check(graph, catalog) } else { Vec::new() };
    findings.extend(oswi_fabrication::check(graph, catalog));
    findings.sort_by_key(|f| f.severity);
    findings
}

pub async fn generate_files(store: &Store, catalog: &Catalog, exports: &Path, project: Uuid, origin: Origin<'_>) -> Result<Manifest> {
    let graph = store.graph(project).await?;
    let materials = shop::shopping_list(&graph, catalog).to_csv();
    let folder = exports.join(project.to_string());
    let workshop = oswi_fabrication::Workshop::load(&workshop_file(exports));
    let mut manifest = oswi_fabrication::generate_with(&graph, catalog, &folder, &[("shopping-list.csv", "csv", materials)], &workshop.print_settings()).await?;
    if let Ok(with_plates) = oswi_fabrication::export_plates(&graph, catalog, &folder, workshop.printer_bed_mm).await {
        manifest = with_plates;
    }
    let (ok, message) = match (&manifest.cad, &manifest.cad_error) {
        (Some(cad), None) => {
            let invalid = cad.parts.iter().filter(|p| !p.valid).count();
            let message = match (invalid, cad.overlaps.len()) {
                (0, 0) => format!("El CAD creó {} sólidos, todos válidos.", cad.step_solids),
                (bad, overlaps) => format!("El CAD encontró {bad} sólidos inválidos y {overlaps} solapamientos."),
            };
            (invalid == 0 && cad.overlaps.is_empty(), message)
        }
        (_, error) => (false, error.clone().unwrap_or_else(|| "No se crearon los archivos CAD.".into())),
    };
    store.append(project, origin, EventPayload::FilesGenerated { files: manifest.files.len(), ok, message }).await?;
    Ok(manifest)
}

#[derive(Clone)]
struct Shared {
    store: Store,
    catalog: Arc<Catalog>,
    builds: Arc<PathBuf>,
    compiles: Arc<Mutex<HashMap<Uuid, u32>>>,
    grants: Arc<RwLock<HashMap<String, ToolContext>>>,
}

/// What a tool call returns: MCP content blocks (`text` and `image`).
#[derive(Debug, Clone)]
pub struct ToolReply {
    pub content: Vec<Value>,
    pub is_error: bool,
}

impl Shared {
    /// Runs one tool call for a session. This is the single path both the MCP endpoint and in-process
    /// (cloud) agents use, so role scoping and per-session limits are the same for both.
    async fn call_tool(&self, context: &ToolContext, name: &str, input: Value) -> ToolReply {
        if name == "look_at_product" && context.role.tools().contains(&name) {
            let seen = async {
                let graph = self.store.graph(context.project_id).await?;
                let folder = context.exports.join(format!("{}-picture", context.project_id));
                booklet::product_picture(&graph, &self.catalog, &folder).await
            }
            .await;
            let content = match &seen {
                Ok(png) => vec![
                    json!({ "type": "text", "text": "The product from six sides: a corner, the front, behind, the side, above and the opposite corner, with its shadow on the ground. Labels are part ids." }),
                    json!({ "type": "image", "data": BASE64.encode(png), "mimeType": "image/png" }),
                ],
                Err(error) => vec![json!({ "type": "text", "text": error.to_string() })],
            };
            return ToolReply { content, is_error: seen.is_err() };
        }
        let outcome = if name != "compile_firmware" {
            tools::call(&self.store, &self.catalog, context, name, input).await
        } else if !context.role.tools().contains(&name) {
            Err(anyhow::anyhow!("el rol {} no puede usar `{name}`", context.role.title()))
        } else if !self.allow_compile(context.session_id) {
            Err(anyhow::anyhow!("se alcanzó el límite de compilaciones de esta tarea. Termina e informa los errores que queden."))
        } else {
            let origin = Origin { session_id: Some(context.session_id), task_key: context.task_key.as_deref() };
            compile_project(&self.store, &self.catalog, &self.builds, context.project_id, origin).await.map(|r| json!(r))
        };
        let (text, is_error) = match outcome {
            Ok(value) => (value.to_string(), false),
            Err(error) => (error.to_string(), true),
        };
        ToolReply { content: vec![json!({ "type": "text", "text": text })], is_error }
    }

    fn allow_compile(&self, session: Uuid) -> bool {
        let Ok(mut compiles) = self.compiles.lock() else { return false };
        let used = compiles.entry(session).or_default();
        *used += 1;
        *used <= COMPILES_PER_SESSION
    }
}

#[derive(Clone)]
pub struct McpServer {
    url: String,
    shared: Shared,
    grants: Arc<RwLock<HashMap<String, ToolContext>>>,
}

pub struct Grant {
    pub token: String,
    grants: Arc<RwLock<HashMap<String, ToolContext>>>,
}

impl Drop for Grant {
    fn drop(&mut self) {
        if let Ok(mut grants) = self.grants.write() {
            grants.remove(&self.token);
        }
    }
}

impl McpServer {
    pub async fn start(store: Store, catalog: Arc<Catalog>, builds: PathBuf) -> Result<Self> {
        let grants = Arc::new(RwLock::new(HashMap::new()));
        let shared = Shared { store, catalog, builds: Arc::new(builds), compiles: Default::default(), grants: grants.clone() };
        let router = Router::new()
            .route("/mcp", post(handle))
            .layer(DefaultBodyLimit::max(1_000_000))
            .with_state(shared.clone());
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await?;
        let url = format!("http://{}/mcp", listener.local_addr()?);
        tokio::spawn(async move {
            if let Err(error) = axum::serve(listener, router).await {
                tracing::error!(%error, "MCP server stopped");
            }
        });
        Ok(Self { url, shared, grants })
    }

    pub fn url(&self) -> &str {
        &self.url
    }

    /// Runs a tool in-process for a cloud agent. `context` is built by the engine for exactly one session
    /// and role, and the same role check as the HTTP endpoint applies. No token is needed or minted.
    pub async fn call_tool(&self, context: &ToolContext, name: &str, input: Value) -> ToolReply {
        self.shared.call_tool(context, name, input).await
    }

    pub fn grant(&self, context: ToolContext) -> Grant {
        let token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
        if let Ok(mut grants) = self.grants.write() {
            grants.insert(token.clone(), context);
        }
        Grant { token, grants: self.grants.clone() }
    }
}

async fn handle(State(shared): State<Shared>, headers: HeaderMap, body: String) -> Response {
    if headers.contains_key(header::ORIGIN) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let context = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .and_then(|token| shared.grants.read().ok()?.get(token).cloned());
    let Some(context) = context else { return StatusCode::UNAUTHORIZED.into_response() };
    let Ok(message) = serde_json::from_str::<Value>(&body) else { return StatusCode::BAD_REQUEST.into_response() };
    let Some(id) = message.get("id").cloned() else { return StatusCode::ACCEPTED.into_response() };
    let params = &message["params"];
    let result = match message["method"].as_str() {
        Some("initialize") => Ok(json!({
            "protocolVersion": params["protocolVersion"].as_str().unwrap_or("2025-06-18"),
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "oswi", "version": env!("CARGO_PKG_VERSION") }
        })),
        Some("ping") => Ok(json!({})),
        Some("tools/list") => Ok(json!({ "tools": tools::definitions(context.role) })),
        Some("tools/call") => {
            let name = params["name"].as_str().unwrap_or_default();
            let input = params.get("arguments").cloned().unwrap_or_else(|| json!({}));
            let reply = shared.call_tool(&context, name, input).await;
            Ok(json!({ "content": reply.content, "isError": reply.is_error }))
        }
        _ => Err(json!({ "code": -32601, "message": "method not found" })),
    };
    reply(id, result)
}

fn reply(id: Value, result: std::result::Result<Value, Value>) -> Response {
    let response = match result {
        Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
        Err(error) => json!({ "jsonrpc": "2.0", "id": id, "error": error }),
    };
    ([(header::CONTENT_TYPE, "application/json")], response.to_string()).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_role_tool_has_a_definition() {
        for role in Role::ALL {
            assert_eq!(definitions(role).len(), role.tools().len(), "{role:?}");
        }
    }
}
