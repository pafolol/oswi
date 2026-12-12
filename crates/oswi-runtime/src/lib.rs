mod community;
pub mod ai;
mod ai_rpc;
mod engine;
mod render;

pub use engine::{Engine, MAX_CONCURRENT_AGENTS};
pub use oswi_storage::Update;

use anyhow::{Context, Result, bail};
use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use oswi_catalog::Catalog;
use oswi_core::{Mode, Patch, ProductGraph, ProviderKind, Role, SharedDesign};
use oswi_storage::{ManagedPostgres, Origin, Store};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use uuid::Uuid;

#[derive(Clone)]
pub struct App {
    pub engine: Engine,
    postgres: Option<Arc<ManagedPostgres>>,
    data_dir: PathBuf,
    monitor: Arc<tokio::sync::Mutex<Option<oswi_firmware::Monitor>>>,
    flash_gate: Arc<oswi_firmware::FlashGate>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateProject {
    prompt: String,
    mode: Mode,
    /// Left out, it is the engine chosen in Ajustes.
    #[serde(default)]
    provider: Option<ProviderKind>,
    model: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ImportProject {
    design: SharedDesign,
    mode: Mode,
    provider: ProviderKind,
    model: Option<String>,
}

#[derive(Deserialize)]
struct ParameterValue {
    id: Uuid,
    name: String,
    value: f32,
}

#[derive(Deserialize)]
struct ShopLink {
    #[serde(default)]
    component: Option<String>,
    #[serde(default)]
    id: Option<Uuid>,
    #[serde(default)]
    part: Option<String>,
    #[serde(default)]
    tool: Option<String>,
    store: String,
}

#[derive(Deserialize)]
struct Upload {
    id: Uuid,
    port: String,
    hash: String,
    #[serde(default)]
    token: String,
}

#[derive(Deserialize)]
struct Confirm {
    id: Uuid,
    port: String,
    hash: String,
}

#[derive(Deserialize)]
struct SerialStart {
    id: Uuid,
    port: String,
    #[serde(default)]
    baud: Option<u32>,
}

#[derive(Deserialize)]
struct SerialSave {
    id: Uuid,
    text: String,
}

#[derive(Deserialize)]
struct ById {
    id: Uuid,
}

#[derive(Deserialize)]
struct Kinematics {
    id: Uuid,
    #[serde(default)]
    values: std::collections::BTreeMap<String, f32>,
    #[serde(default)]
    link: String,
    #[serde(default)]
    steps: Option<usize>,
}

/// The poses of one link over its whole range, the others held at the values the user set.
fn sweep_of(graph: &ProductGraph, by: &Kinematics) -> Result<oswi_fabrication::kinematics::Sweep> {
    let link = graph.links.iter().find(|l| l.id == by.link).with_context(|| format!("no existe el enlace `{}`", by.link))?;
    let mut others = by.values.clone();
    others.remove(&by.link);
    oswi_fabrication::kinematics::sweep(graph, &by.link, link.min, link.max, by.steps.unwrap_or(72), &others).map_err(|e| anyhow::anyhow!(e))
}

#[derive(Deserialize)]
struct Message {
    id: Uuid,
    text: String,
}

#[derive(Deserialize)]
struct Approval {
    id: Uuid,
    approved: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MovePart {
    id: Uuid,
    part_id: String,
    position: [f32; 3],
}

fn params<T: DeserializeOwned>(value: Value) -> Result<T> {
    serde_json::from_value(value).context("solicitud inválida")
}

const MAX_PROMPT: usize = 8_000;

/// Checks a shared design is well-formed, only uses parts this build knows, and obeys the same rules as
/// graph patches. Returns the graph to store, with its id counter moved past the ids it already has.
fn check_import(design: &SharedDesign, catalog: &Catalog) -> Result<ProductGraph> {
    design.check().map_err(anyhow::Error::msg)?;
    if design.prompt.trim().len() > MAX_PROMPT {
        bail!("la descripción de este diseño es demasiado larga para importarla");
    }
    let graph = &design.graph;
    let unknown: BTreeSet<&str> =
        graph.parts.iter().filter_map(|p| p.catalog_id.as_deref()).filter(|id| catalog.get(id).is_none()).collect();
    if !unknown.is_empty() {
        bail!("este diseño usa piezas que esta versión no conoce: {}", unknown.into_iter().collect::<Vec<_>>().join(", "));
    }
    graph.validate(catalog).map_err(|e| anyhow::anyhow!("no se puede importar este diseño: {e}"))?;
    let mut graph = graph.clone();
    graph.normalize_counter();
    Ok(graph)
}

fn project_name(prompt: &str) -> String {
    let first = prompt.lines().next().unwrap_or(prompt).trim();
    let mut stripped = first;
    for prefix in ["design ", "build ", "create ", "make ", "an ", "a ", "diseña ", "construye ", "crea ", "haz ", "hazme ", "quiero ", "un ", "una "] {
        if stripped.get(..prefix.len()).is_some_and(|s| s.eq_ignore_ascii_case(prefix)) {
            stripped = &stripped[prefix.len()..];
        }
    }
    let clause = stripped.split([',', '.', ';']).next().unwrap_or(stripped);
    let clause = clause.split(" that ").next().unwrap_or(clause);
    let clause = clause.split(" with ").next().unwrap_or(clause);
    let clause = clause.split(" using ").next().unwrap_or(clause);
    let clause = [" que ", " con ", " usando "].iter().fold(clause, |c, sep| c.split(sep).next().unwrap_or(c));
    let mut words: Vec<&str> = clause.split_whitespace().take(6).collect();
    while words.last().is_some_and(|w| ["a", "an", "the", "and", "or", "of", "to", "for", "in", "on", "un", "una", "el", "la", "y", "o", "de", "para", "en"].contains(w)) {
        words.pop();
    }
    let name: String = words.join(" ").chars().take(60).collect();
    let mut chars = name.chars();
    match chars.next() {
        Some(c) => c.to_uppercase().chain(chars).collect(),
        None => "Producto sin nombre".into(),
    }
}

impl App {
    /// The macOS app: API keys go to the Keychain.
    pub async fn boot_native(data_dir: &Path) -> Result<Self> {
        #[cfg(target_os = "macos")]
        let secrets: Arc<dyn oswi_providers::SecretStore> = Arc::new(oswi_providers::Keychain::new(ai::KEYCHAIN_SERVICE));
        #[cfg(not(target_os = "macos"))]
        let secrets: Arc<dyn oswi_providers::SecretStore> = Arc::new(oswi_providers::NoSecrets);
        Self::boot_with(data_dir, secrets).await
    }

    /// Without secure storage (the browser development server): API keys cannot be saved.
    pub async fn boot(data_dir: &Path) -> Result<Self> {
        Self::boot_with(data_dir, Arc::new(oswi_providers::NoSecrets)).await
    }

    pub async fn boot_with(data_dir: &Path, secrets: Arc<dyn oswi_providers::SecretStore>) -> Result<Self> {
        std::fs::create_dir_all(data_dir)?;
        let (store, postgres) = match std::env::var("OSWI_DATABASE_URL") {
            Ok(url) => (Store::connect_url(&url).await?, None),
            Err(_) => {
                let postgres = ManagedPostgres::new(data_dir)?;
                let options = postgres.start().await?;
                (Store::connect(options).await?, Some(Arc::new(postgres)))
            }
        };
        let catalog = Arc::new(Catalog::builtin()?);
        let ai = Arc::new(ai::Ai::load(data_dir.join("ai-settings.json"), secrets));
        let engine = Engine::new(store, catalog, data_dir.join("workspaces"), ai).await?;
        Ok(Self { engine, postgres, data_dir: data_dir.to_owned(), monitor: Arc::default(), flash_gate: Arc::default() })
    }

    pub async fn shutdown(&self) {
        self.engine.cancel_all();
        self.close_monitor().await;
        tokio::time::sleep(std::time::Duration::from_millis(300)).await;
        self.engine.store.close().await;
        if let Some(postgres) = &self.postgres
            && let Err(error) = postgres.stop().await
        {
            tracing::warn!(%error, "could not stop PostgreSQL");
        }
    }

    async fn close_monitor(&self) {
        if let Some(monitor) = self.monitor.lock().await.take() {
            monitor.stop().await;
        }
    }

    /// The build booklet for a project, redrawn only when something in it changed.
    async fn booklet(&self, id: Uuid) -> Result<PathBuf> {
        let (project, graph, _, _) = self.engine.store.snapshot(id).await?;
        let workshop = oswi_fabrication::Workshop::load(&oswi_mcp::workshop_file(&self.engine.exports));
        let job = |date: &str| oswi_mcp::booklet_job(project.name.trim_end_matches(" using"), &graph, &self.engine.catalog, &workshop, date);
        let key = oswi_fabrication::booklet_key(&job(""));
        let folder = self.engine.exports.join(format!("{id}-booklet"));
        let file = folder.join("booklet.pdf");
        if file.is_file() && tokio::fs::read_to_string(folder.join("key")).await.is_ok_and(|saved| saved == key) {
            return Ok(file);
        }
        let file = oswi_fabrication::booklet(job(&chrono::Local::now().format("%Y-%m-%d").to_string()), &folder).await?;
        tokio::fs::write(folder.join("key"), key).await?;
        Ok(file)
    }

    pub async fn dispatch(&self, method: &str, input: Value) -> Result<Value> {
        let store = &self.engine.store;
        // The one place every fault-scenario method passes through: never with a real board attached.
        if oswi_firmware::is_fault_rpc(method) {
            if self.monitor.lock().await.is_some() {
                bail!(
                    "hay una placa real conectada. Cierra el monitor serial y desconéctala antes de simular fallas."
                );
            }
            oswi_firmware::fault_guard(method).await?;
        }
        Ok(match method {
            "system.status" => json!({
                "providers": oswi_providers::detect().await,
                "database": if self.postgres.is_some() { "managed" } else { "external" },
                "dataDir": self.data_dir,
                "maxConcurrentAgents": MAX_CONCURRENT_AGENTS,
                "roles": Role::ALL.map(|r| json!({ "id": r, "title": r.title() })),
            }),
            m if m.starts_with("ai.") || m == "runs.stats" => self.ai_rpc(m, input).await?,
            "catalog.list" => json!(self.engine.catalog.all()),
            "catalog.materials" => json!(self.engine.catalog.materials()),
            m if m.starts_with("community.") => community::call(&self.data_dir, m, input)?,
            "projects.list" => json!(store.projects().await?),
            "projects.create" => {
                let new: CreateProject = params(input)?;
                let prompt = new.prompt.trim();
                if prompt.is_empty() || prompt.len() > MAX_PROMPT {
                    bail!("describe el producto en 1 a 8000 caracteres");
                }
                let model = new.model.as_deref().map(str::trim).filter(|m| !m.is_empty());
                if let Some(m) = model
                    && !m.chars().all(|c| c.is_ascii_alphanumeric() || "-._:/[]".contains(c))
                {
                    bail!("ese nombre de modelo tiene caracteres no admitidos");
                }
                let (provider, model) = match new.provider {
                    Some(provider) => (provider, model.map(str::to_owned)),
                    None => {
                        let default = self.engine.ai.default_choice();
                        (default.provider, model.map(str::to_owned).or(default.model))
                    }
                };
                let project = store
                    .create_project(&project_name(prompt), prompt, new.mode, provider, model.as_deref())
                    .await?;
                self.engine.send_message(project.id, prompt.to_owned()).await?;
                json!(project)
            }
            "projects.import" => {
                let import: ImportProject = params(input)?;
                let graph = check_import(&import.design, &self.engine.catalog)?;
                let model = import.model.as_deref().map(str::trim).filter(|m| !m.is_empty());
                if let Some(m) = model
                    && !m.chars().all(|c| c.is_ascii_alphanumeric() || "-._:/[]".contains(c))
                {
                    bail!("ese nombre de modelo tiene caracteres no admitidos");
                }
                let design = import.design;
                let name = design.name.trim();
                let prompt = Some(design.prompt.trim()).filter(|p| !p.is_empty()).unwrap_or(name);
                let project = store
                    .create_project_with_graph(name, prompt, import.mode, import.provider, model, graph)
                    .await?;
                json!(project)
            }
            "projects.snapshot" => {
                let by: ById = params(input)?;
                let (project, graph, tasks, events) = store.snapshot(by.id).await?;
                let mut findings = oswi_mcp::check_project(&graph, &self.engine.catalog);
                let fabrication = oswi_fabrication::uses_fabrication(&graph)
                    .then(|| oswi_fabrication::plan(&graph, &self.engine.catalog));
                let folder = self.engine.exports.join(by.id.to_string());
                let files = oswi_fabrication::read_manifest(&folder, &graph, &self.engine.catalog).await;
                if let Some(manifest) = &files {
                    findings.extend(manifest.findings(&graph));
                    findings.sort_by_key(|f| f.severity);
                }
                let steps = fabrication.as_ref().map(|p| p.steps.as_slice()).unwrap_or_default();
                let workshop = oswi_fabrication::Workshop::load(&oswi_mcp::workshop_file(&self.engine.exports));
                findings.extend(workshop.check(&graph, &self.engine.catalog));
                findings.sort_by_key(|f| f.severity);
                let missing_tools = workshop.missing(steps);
                let guide = oswi_mcp::guide_order(&graph, &self.engine.catalog, steps);
                json!({
                    "guide": guide,
                    "missingTools": missing_tools,
                    "fabrication": fabrication,
                    "files": files,
                    "plates": oswi_fabrication::plate_plan(&graph, &self.engine.catalog, files.as_ref(), workshop.printer_bed_mm),
                    "project": project,
                    "categories": graph.categories(&self.engine.catalog),
                    "graph": graph,
                    "tasks": tasks,
                    "events": events,
                    "findings": findings,
                    "running": self.engine.is_running(by.id),
                    "advisorBusy": self.engine.is_chatting(by.id),
                })
            }
            "projects.send" => {
                let message: Message = params(input)?;
                let text = message.text.trim();
                if text.is_empty() || text.len() > 8_000 {
                    bail!("escribe un mensaje de 1 a 8000 caracteres");
                }
                self.engine.send_message(message.id, text.to_owned()).await?;
                json!(null)
            }
            "projects.approve" => {
                self.engine.approve_plan(params::<ById>(input)?.id).await?;
                json!(null)
            }
            "projects.cancel" => {
                self.engine.cancel(params::<ById>(input)?.id).await?;
                json!(null)
            }
            "approvals.resolve" => {
                let approval: Approval = params(input)?;
                self.engine.resolve_approval(approval.id, approval.approved)?;
                json!(null)
            }
            "parts.move" => {
                let moved: MovePart = params(input)?;
                let patch = Patch::MovePart { part_id: moved.part_id, position: moved.position, rotation: None };
                store.apply_patch(&self.engine.catalog, moved.id, Origin::default(), patch).await?;
                json!(null)
            }
            "firmware.compile" => {
                let by: ById = params(input)?;
                if self.engine.is_running(by.id) {
                    bail!("espera a que tu equipo termine antes de compilar");
                }
                let report = oswi_mcp::compile_project(store, &self.engine.catalog, &self.engine.builds, by.id, Origin::default()).await?;
                json!(report)
            }
            "device.status" => {
                let by: ById = params(input)?;
                let graph = store.graph(by.id).await?;
                let fqbn = oswi_mcp::board_of(&graph, &self.engine.catalog)?;
                let ports = oswi_firmware::list_ports().await?;
                let ports: Vec<Value> = ports
                    .iter()
                    .map(|p| json!({ "address": p.address, "name": p.name, "fqbns": p.fqbns, "check": oswi_firmware::board_check(p, fqbn) }))
                    .collect();
                json!({
                    "fqbn": fqbn,
                    "hash": oswi_firmware::program_hash(&graph.firmware, fqbn),
                    "ports": ports,
                    "core": oswi_firmware::core_status(fqbn).await.ok(),
                    "bauds": oswi_firmware::BAUD_RATES,
                    "baud": oswi_firmware::baud_rate(&graph.firmware),
                })
            }
            "device.confirm" => {
                // Issued only here, from the button the user presses in the confirmation dialog.
                let request: Confirm = params(input)?;
                let graph = store.graph(request.id).await?;
                let fqbn = oswi_mcp::board_of(&graph, &self.engine.catalog)?;
                if oswi_firmware::program_hash(&graph.firmware, fqbn) != request.hash {
                    bail!("el programa cambió desde que lo viste. Revísalo y vuelve a intentarlo.");
                }
                let ports = oswi_firmware::list_ports().await?;
                let Some(port) = ports.iter().find(|p| p.address == request.port) else {
                    bail!("no hay ninguna placa USB en ese puerto. Conéctala y vuelve a buscar.");
                };
                let check = oswi_firmware::board_check(port, fqbn);
                if check.level == oswi_firmware::BoardLevel::Block {
                    bail!("{}", check.message);
                }
                let token = self
                    .flash_gate
                    .issue(request.id, &request.port, &request.hash);
                json!({ "token": token, "expiresInSeconds": oswi_firmware::TOKEN_LIFETIME.as_secs() })
            }
            "device.install_core" => {
                // The approval itself: the UI has already shown the exact commands and sources.
                let by: ById = params(input)?;
                if self.engine.is_running(by.id) {
                    bail!("espera a que tu equipo termine antes de instalar la placa");
                }
                let graph = store.graph(by.id).await?;
                let fqbn = oswi_mcp::board_of(&graph, &self.engine.catalog)?;
                oswi_firmware::install_core(fqbn).await?;
                json!(oswi_firmware::core_status(fqbn).await?)
            }
            "device.upload" => {
                let request: Upload = params(input)?;
                if self.engine.is_running(request.id) {
                    bail!("espera a que tu equipo termine antes de cargar el programa");
                }
                let graph = store.graph(request.id).await?;
                let fqbn = oswi_mcp::board_of(&graph, &self.engine.catalog)?;
                let hash = oswi_firmware::program_hash(&graph.firmware, fqbn);
                self.flash_gate.consume(
                    &request.token,
                    request.id,
                    &request.port,
                    &request.hash,
                )?;
                if hash != request.hash {
                    bail!(
                        "el programa cambió desde que lo confirmaste. Revísalo y vuelve a cargarlo."
                    );
                }
                self.close_monitor().await;
                oswi_firmware::upload(
                    &graph.firmware,
                    fqbn,
                    &request.port,
                    &self.engine.builds.join(request.id.to_string()),
                )
                .await?;
                json!(null)
            }
            "serial.start" => {
                let request: SerialStart = params(input)?;
                let graph = store.graph(request.id).await?;
                self.close_monitor().await;
                let baud = request
                    .baud
                    .unwrap_or_else(|| oswi_firmware::baud_rate(&graph.firmware));
                let (sink_store, port) = (store.clone(), request.port.clone());
                let sink: oswi_firmware::LineSink =
                    Box::new(move |lines| sink_store.publish_serial(port.clone(), lines));
                let monitor =
                    oswi_firmware::Monitor::start(&request.port, baud, Some(sink)).await?;
                *self.monitor.lock().await = Some(monitor);
                json!({ "baud": baud })
            }
            "serial.read" => {
                let after = input.get("after").and_then(Value::as_u64).unwrap_or(0);
                match self.monitor.lock().await.as_mut() {
                    Some(monitor) => {
                        json!({ "open": monitor.alive(), "lines": monitor.since(after) })
                    }
                    None => json!({ "open": false, "lines": [] }),
                }
            }
            "serial.send" => {
                let text = input
                    .get("text")
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                match self.monitor.lock().await.as_mut() {
                    Some(monitor) => monitor.send(text).await?,
                    None => bail!("primero abre la conversación con la placa"),
                }
                json!(null)
            }
            "serial.save" => {
                let request: SerialSave = params(input)?;
                if request.text.len() > 200_000 {
                    bail!("el registro es demasiado grande para guardarlo");
                }
                let folder = self.engine.exports.join(format!("{}-serial", request.id));
                tokio::fs::create_dir_all(&folder).await?;
                let file = folder.join(format!(
                    "serial-{}.txt",
                    chrono::Local::now().format("%Y%m%d-%H%M%S")
                ));
                tokio::fs::write(&file, request.text).await?;
                json!({ "path": file.display().to_string() })
            }
            "serial.stop" => {
                self.close_monitor().await;
                json!(null)
            }
            "shop.list" => {
                let graph = store.graph(params::<ById>(input)?.id).await?;
                json!(oswi_mcp::shopping_list(&graph, &self.engine.catalog))
            }
            "shop.ask" => {
                let message: Message = params(input)?;
                let text = message.text.trim();
                if text.is_empty() || text.len() > 2_000 {
                    bail!("escribe una pregunta de 1 a 2000 caracteres");
                }
                self.engine.ask_advisor(message.id, text.to_owned()).await?;
                json!(null)
            }
            "shop.stop" => {
                self.engine.end_chat(params::<ById>(input)?.id);
                json!(null)
            }
            "shop.open" => {
                let link: ShopLink = params(input)?;
                let url = match (&link.tool, &link.component, link.id, &link.part) {
                    (Some(tool), ..) => oswi_fabrication::tool_search(tool).and_then(|query| oswi_mcp::search_url(query, &link.store)),
                    (None, Some(component), _, _) => oswi_mcp::store_url(&self.engine.catalog, component, &link.store),
                    (None, None, Some(id), Some(part)) => {
                        let graph = store.graph(id).await?;
                        graph.part(part).and_then(|p| p.bought.as_ref()).and_then(|b| oswi_mcp::search_url(&b.search, &link.store))
                    }
                    _ => None,
                }
                .context("no hay enlace de compra para eso")?;
                std::process::Command::new("/usr/bin/open").arg(&url).spawn().context("no se pudo abrir tu navegador")?;
                json!(url)
            }
            "parameters.set" => {
                let set: ParameterValue = params(input)?;
                if self.engine.is_running(set.id) {
                    bail!("espera a que tu equipo termine antes de cambiar las medidas");
                }
                let graph = store.graph(set.id).await?;
                let parameter = graph.parameters.iter().find(|p| p.name == set.name).context("no existe esa medida")?;
                let patch = Patch::SetParameter {
                    min: parameter.min.map(|m| m.min(set.value)),
                    max: parameter.max.map(|m| m.max(set.value)),
                    name: set.name,
                    label: None,
                    value: set.value,
                };
                store.apply_patch(&self.engine.catalog, set.id, Origin::default(), patch).await?;
                json!(null)
            }
            "files.generate" => {
                let by: ById = params(input)?;
                if self.engine.is_running(by.id) {
                    bail!("espera a que tu equipo termine antes de crear los archivos");
                }
                json!(oswi_mcp::generate_files(store, &self.engine.catalog, &self.engine.exports, by.id, Origin::default()).await?)
            }
            "workshop.get" => json!(oswi_fabrication::Workshop::load(&oswi_mcp::workshop_file(&self.engine.exports))),
            "workshop.set" => {
                let workshop: oswi_fabrication::Workshop = params(input)?;
                let file = oswi_mcp::workshop_file(&self.engine.exports);
                if let Some(folder) = file.parent() {
                    std::fs::create_dir_all(folder)?;
                }
                workshop.save(&file)?;
                json!(null)
            }
            "booklet.open" => {
                let quiet = input.get("quiet").and_then(Value::as_bool).unwrap_or(false);
                let file = self.booklet(params::<ById>(input)?.id).await?;
                if !quiet {
                    std::process::Command::new("/usr/bin/open").arg(&file).spawn().context("no se pudo abrir el cuadernillo")?;
                }
                json!(file.display().to_string())
            }
            "booklet.data" => {
                let file = self.booklet(params::<ById>(input)?.id).await?;
                json!(BASE64.encode(tokio::fs::read(&file).await?))
            }
            "simulate" => {
                let (_, graph, _, _) = store.snapshot(params::<ById>(input)?.id).await?;
                json!(oswi_fabrication::simulate(&graph, &self.engine.catalog))
            }
            "kinematics.analyze" => {
                let (_, graph, _, _) = store.snapshot(params::<ById>(input)?.id).await?;
                json!({ "links": oswi_fabrication::kinematics::analyze(&graph).map_err(|e| anyhow::anyhow!(e))? })
            }
            "kinematics.pose" => {
                let by: Kinematics = params(input)?;
                let (_, graph, _, _) = store.snapshot(by.id).await?;
                json!(oswi_fabrication::kinematics::solve(&graph, &by.values).map_err(|e| anyhow::anyhow!(e))?)
            }
            "kinematics.sweep" => {
                let by: Kinematics = params(input)?;
                let (_, graph, _, _) = store.snapshot(by.id).await?;
                json!(sweep_of(&graph, &by)?)
            }
            "kinematics.collide" => {
                let by: Kinematics = params(input)?;
                if self.engine.is_running(by.id) {
                    bail!("espera a que tu equipo termine antes de buscar colisiones");
                }
                let (_, graph, _, _) = store.snapshot(by.id).await?;
                let swept = sweep_of(&graph, &by)?;
                let folder = self.engine.exports.join(by.id.to_string());
                // The collision uses the CAD meshes: make them first when they are missing or out of date.
                let current = oswi_fabrication::read_manifest(&folder, &graph, &self.engine.catalog).await.is_some_and(|m| !m.outdated && m.cad_error.is_none());
                if !current {
                    oswi_mcp::generate_files(store, &self.engine.catalog, &self.engine.exports, by.id, Origin::default()).await?;
                }
                json!(oswi_fabrication::collision::collide(&graph, &self.engine.catalog, &folder, &swept).await?)
            }
            "model.data" => {
                let (entry, file) = oswi_mcp::find_model(&self.engine.exports, input["key"].as_str().unwrap_or_default())?;
                json!({ "size": entry.size, "glb": BASE64.encode(tokio::fs::read(&file).await?) })
            }
            "part.mesh" => {
                #[derive(Deserialize)]
                struct ByPart {
                    id: Uuid,
                    part: String,
                }
                let by: ByPart = params(input)?;
                let graph = store.graph(by.id).await?;
                let folder = self.engine.exports.join(by.id.to_string());
                let manifest = oswi_fabrication::read_manifest(&folder, &graph, &self.engine.catalog).await;
                let (file, fingerprint) = part_mesh_file(&folder, manifest.as_ref(), &graph, &by.part)?;
                json!({ "fingerprint": fingerprint, "glb": BASE64.encode(tokio::fs::read(&file).await?) })
            }
            "file.data" => {
                #[derive(Deserialize)]
                struct ByFile {
                    id: Uuid,
                    path: String,
                    #[serde(default)]
                    reveal: bool,
                }
                let by: ByFile = params(input)?;
                let graph = store.graph(by.id).await?;
                let folder = self.engine.exports.join(by.id.to_string());
                let manifest = oswi_fabrication::read_manifest(&folder, &graph, &self.engine.catalog).await.context("primero crea los archivos")?;
                let file = manifest.listed_file(&folder, &by.path)?;
                if by.reveal {
                    std::process::Command::new("/usr/bin/open").arg("-R").arg(&file).spawn().context("no se pudo abrir la carpeta")?;
                    return Ok(json!(null));
                }
                json!({ "name": by.path, "data": BASE64.encode(tokio::fs::read(&file).await?) })
            }
            "photo.render" => {
                let id = params::<ById>(json!({ "id": input["id"] }))?.id;
                let scene = BASE64.decode(input["scene"].as_str().unwrap_or_default()).context("la escena llegó incompleta")?;
                let file = self.engine.exports.join(format!("{id}-photo")).join("foto.png");
                oswi_fabrication::photograph(&input["job"], scene, &file).await?;
                json!({ "png": BASE64.encode(tokio::fs::read(&file).await?), "path": file.display().to_string() })
            }
            m if m.starts_with("render.") => self.render_rpc(m, input).await?,
            "photo.reveal" => {
                let id = params::<ById>(input)?.id;
                let file = self.engine.exports.join(format!("{id}-photo")).join("foto.png");
                if !file.is_file() {
                    bail!("primero toma la foto");
                }
                std::process::Command::new("/usr/bin/open").arg("-R").arg(&file).spawn().context("no se pudo abrir la carpeta")?;
                json!(null)
            }
            "files.reveal" => {
                let by: ById = params(input)?;
                let folder = self.engine.exports.join(by.id.to_string());
                if !folder.is_dir() {
                    bail!("primero crea los archivos");
                }
                std::process::Command::new("/usr/bin/open").arg(&folder).spawn().context("no se pudo abrir la carpeta")?;
                json!(null)
            }
            "checks.run" => {
                self.engine.run_checks(params::<ById>(input)?.id).await?;
                json!(null)
            }
            other => bail!("método desconocido `{other}`"),
        })
    }
}

/// The CAD mesh of a made part, only when the manifest is current for this graph. The file name comes from
/// the manifest and is checked to be a bare `.glb` name inside the project's own folder.
fn part_mesh_file(folder: &Path, manifest: Option<&oswi_fabrication::Manifest>, graph: &ProductGraph, part: &str) -> Result<(PathBuf, String)> {
    if graph.part(part).is_none_or(|p| p.solid.is_none()) {
        bail!("esa pieza no se fabrica");
    }
    let manifest = manifest.filter(|m| !m.outdated && m.cad_error.is_none()).context("los archivos no están al día")?;
    let entry = manifest
        .files
        .iter()
        .find(|f| f.kind == "glb" && f.part.as_deref() == Some(part))
        .context("esa pieza no tiene malla CAD")?;
    let name = entry.path.as_str();
    if !oswi_core::graph::is_safe_relative_path(name) || name.contains('/') || !name.ends_with(".glb") {
        bail!("el nombre de la malla no es válido");
    }
    let file = folder.join(name);
    if !file.is_file() {
        bail!("la malla CAD ya no está");
    }
    Ok((file, manifest.fingerprint.clone()))
}

#[cfg(test)]
mod tests {
    use super::{check_import, part_mesh_file, project_name};
    use oswi_catalog::Catalog;
    use oswi_core::graph::{FirmwareFile, Part, PinRef, Wire};
    use oswi_core::{ProductGraph, SharedDesign};

    fn part(id: &str, catalog_id: Option<&str>) -> Part {
        Part {
            id: id.into(),
            name: id.into(),
            catalog_id: catalog_id.map(Into::into),
            custom: None,
            position: [0.0; 3],
            rotation: [0.0; 3],
            solid: None,
            resolved: None,
            bought: None,
            model: None,
        }
    }

    fn design(graph: ProductGraph) -> SharedDesign {
        SharedDesign::new("Rover", "", graph)
    }

    #[test]
    fn bundled_examples_import_with_a_build_guide() {
        let catalog = Catalog::builtin().unwrap();
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../examples");
        let mut count = 0;
        for entry in std::fs::read_dir(root).expect("bundled example directory") {
            let path = entry.unwrap().path();
            if path.extension().and_then(|ext| ext.to_str()) != Some("json") {
                continue;
            }
            count += 1;
            let name = path.display();
            let json = std::fs::read_to_string(&path).unwrap();
            let design: SharedDesign = serde_json::from_str(&json).unwrap_or_else(|e| panic!("{name}: {e}"));
            let graph = check_import(&design, &catalog).unwrap_or_else(|e| panic!("{name}: {e}"));
            let errors: Vec<_> = oswi_mcp::check_project(&graph, &catalog)
                .into_iter()
                .filter(|finding| finding.severity == oswi_core::Severity::Error)
                .collect();
            assert!(errors.is_empty(), "{name}: {errors:#?}");
            let guide = oswi_mcp::guide_order(&graph, &catalog, &[]);
            assert!(guide.iter().any(|step| matches!(step, oswi_mcp::GuideStep::Place { .. })), "{name}");
            assert!(guide.iter().any(|step| matches!(step, oswi_mcp::GuideStep::Wire { .. })), "{name}");
            assert!(guide.iter().any(|step| matches!(step, oswi_mcp::GuideStep::Program { .. })), "{name}");
        }
        assert!(count >= 4, "expected at least four bundled examples");
    }

    #[test]
    fn part_mesh_refuses_anything_but_a_current_mesh_of_a_made_part() {
        use oswi_fabrication::{FileEntry, Manifest};
        let folder = std::env::temp_dir().join(format!("oswi-mesh-test-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::write(folder.join("p1-strap.glb"), b"glb").unwrap();
        let mut made = part("p1", None);
        made.solid = Some(serde_json::from_value(serde_json::json!({ "shape": "box", "material": "m", "size": [1, 1, 1], "position": [0, 0, 0] })).unwrap());
        let graph = ProductGraph { parts: vec![made, part("p2", None)], ..Default::default() };
        let entry = |path: &str, part: &str| FileEntry { path: path.into(), kind: "glb".into(), part: Some(part.into()) };
        let manifest = |files: Vec<FileEntry>, outdated: bool| Manifest { fingerprint: "f".into(), files, cad: None, cad_error: None, print_settings: None, outdated };
        let current = manifest(vec![entry("p1-strap.glb", "p1"), entry("../secret.glb", "p2")], false);

        let (file, fingerprint) = part_mesh_file(&folder, Some(&current), &graph, "p1").unwrap();
        assert_eq!((file, fingerprint.as_str()), (folder.join("p1-strap.glb"), "f"));
        assert!(part_mesh_file(&folder, Some(&current), &graph, "p3").is_err(), "unknown part");
        assert!(part_mesh_file(&folder, Some(&current), &graph, "p2").is_err(), "not a made part");
        assert!(part_mesh_file(&folder, None, &graph, "p1").is_err(), "no manifest");
        assert!(part_mesh_file(&folder, Some(&manifest(current.files.clone(), true)), &graph, "p1").is_err(), "outdated");
        for bad in ["../x.glb", "/etc/passwd.glb", "a/b.glb", "p1-strap.stl", "missing.glb"] {
            let hostile = manifest(vec![entry(bad, "p1")], false);
            assert!(part_mesh_file(&folder, Some(&hostile), &graph, "p1").is_err(), "{bad}");
        }
        let _ = std::fs::remove_dir_all(&folder);
    }

    #[test]
    fn accepts_a_known_design() {
        let catalog = Catalog::builtin().unwrap();
        let graph = ProductGraph { parts: vec![part("p1", Some("led-5mm")), part("p2", None)], ..Default::default() };
        assert!(check_import(&design(graph), &catalog).is_ok());
    }

    #[test]
    fn rejects_unknown_parts_listing_them() {
        let catalog = Catalog::builtin().unwrap();
        let parts = vec![part("p1", Some("nope-b")), part("p2", Some("nope-a")), part("p3", Some("nope-a"))];
        let error = check_import(&design(ProductGraph { parts, ..Default::default() }), &catalog).unwrap_err();
        assert_eq!(error.to_string(), "este diseño usa piezas que esta versión no conoce: nope-a, nope-b");
    }

    #[test]
    fn rejects_oversized_designs_and_bad_headers() {
        let catalog = Catalog::builtin().unwrap();
        let parts = (0..501).map(|i| part(&format!("p{i}"), None)).collect();
        assert!(check_import(&design(ProductGraph { parts, ..Default::default() }), &catalog).is_err());

        let firmware = vec![FirmwareFile { path: "main.ino".into(), content: "x".repeat(512 * 1024 + 1) }];
        assert!(check_import(&design(ProductGraph { firmware, ..Default::default() }), &catalog).is_err());

        let mut wrong = design(ProductGraph::default());
        wrong.format = "other".into();
        assert!(check_import(&wrong, &catalog).is_err());
    }

    #[test]
    fn rejects_coordinates_a_patch_would_reject() {
        let catalog = Catalog::builtin().unwrap();
        for bad in [f32::INFINITY, f32::NAN, 1e30, -5_001.0] {
            let mut moved = part("p1", Some("led-5mm"));
            moved.position[0] = bad;
            let graph = ProductGraph { parts: vec![moved], ..Default::default() };
            assert!(check_import(&design(graph), &catalog).is_err(), "{bad}");
        }
    }

    #[test]
    fn rejects_duplicate_ids_and_dangling_wires() {
        let catalog = Catalog::builtin().unwrap();
        let parts = vec![part("p1", None), part("p1", None)];
        assert!(check_import(&design(ProductGraph { parts, ..Default::default() }), &catalog).is_err());

        let pin = |part: &str| PinRef { part: part.into(), pin: "GND".into() };
        let wire = |id: &str, a: &str, b: &str| Wire { id: id.into(), from: pin(a), to: pin(b), color: "#fff".into() };
        let parts = vec![part("P1", Some("esp32-devkitc")), part("P2", Some("hc-sr04"))];
        let ok = ProductGraph { parts: parts.clone(), wires: vec![wire("W3", "P1", "P2")], ..Default::default() };
        assert!(check_import(&design(ok), &catalog).is_ok());
        let dangling = ProductGraph { parts: parts.clone(), wires: vec![wire("W3", "P1", "P9")], ..Default::default() };
        assert!(check_import(&design(dangling), &catalog).is_err());
        let twice = vec![wire("W3", "P1", "P2"), wire("W3", "P2", "P1")];
        assert!(check_import(&design(ProductGraph { parts, wires: twice, ..Default::default() }), &catalog).is_err());
    }

    #[test]
    fn normalizes_a_missing_counter() {
        let catalog = Catalog::builtin().unwrap();
        let graph = ProductGraph { parts: vec![part("P1", None), part("M7", None)], ..Default::default() };
        assert_eq!(graph.counter, 0);
        let imported = check_import(&design(graph), &catalog).unwrap();
        assert_eq!(imported.counter, 7);
    }

    #[test]
    fn applies_the_graphs_part_and_firmware_limits() {
        let catalog = Catalog::builtin().unwrap();
        let parts = |n: usize| (0..n).map(|i| part(&format!("M{i}"), None)).collect();
        assert!(check_import(&design(ProductGraph { parts: parts(200), ..Default::default() }), &catalog).is_ok());
        assert!(check_import(&design(ProductGraph { parts: parts(201), ..Default::default() }), &catalog).is_err());

        let file = |path: &str, size: usize| FirmwareFile { path: path.into(), content: "x".repeat(size) };
        let firmware = |files| ProductGraph { firmware: files, ..Default::default() };
        assert!(check_import(&design(firmware(vec![file("src/main.cpp", 200_000)])), &catalog).is_ok());
        assert!(check_import(&design(firmware(vec![file("src/main.cpp", 200_001)])), &catalog).is_err());
        for path in ["../x", "/etc/passwd", "a\\b", ""] {
            assert!(check_import(&design(firmware(vec![file(path, 1)])), &catalog).is_err(), "{path}");
        }
    }

    #[test]
    fn caps_the_prompt_like_project_creation() {
        let catalog = Catalog::builtin().unwrap();
        let mut long = design(ProductGraph::default());
        long.prompt = format!("  {}  ", "p".repeat(8_000));
        assert!(check_import(&long, &catalog).is_ok());
        long.prompt = "p".repeat(8_001);
        assert!(check_import(&long, &catalog).is_err());
    }

    #[test]
    fn names_projects_from_prompts() {
        assert_eq!(
            project_name("Design an autonomous rover that navigates around obstacles, costs less than $100"),
            "Autonomous rover"
        );
        assert_eq!(project_name("smart plant pot"), "Smart plant pot");
        assert_eq!(project_name("A desk plant monitor with a small screen"), "Desk plant monitor");
        assert_eq!(project_name("   "), "Producto sin nombre");
    }

    #[test]
    fn every_workshop_tool_links_to_an_amazon_search() {
        let ids = oswi_fabrication::TOOLS.iter().map(|(id, _, _)| *id).chain(["printer"]);
        for id in ids {
            let url = oswi_fabrication::tool_search(id).and_then(|query| oswi_mcp::search_url(query, "Amazon"));
            assert!(url.is_some_and(|u| u.starts_with("https://www.amazon.com/s?k=")), "{id}");
        }
    }

    #[test]
    fn names_projects_from_spanish_prompts() {
        assert_eq!(
            project_name("Diseña un robot autónomo que esquiva obstáculos, cuesta menos de $100"),
            "Robot autónomo"
        );
        assert_eq!(project_name("una maceta inteligente"), "Maceta inteligente");
        assert_eq!(project_name("Quiero un escritorio con cajones"), "Escritorio");
        assert_eq!(project_name("Hazme una hamaca con motor para mecerla"), "Hamaca");
    }
}
