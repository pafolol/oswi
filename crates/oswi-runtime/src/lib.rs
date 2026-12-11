mod engine;

pub use engine::{Engine, MAX_CONCURRENT_AGENTS};
pub use oswi_storage::Update;

use anyhow::{Context, Result, bail};
use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use oswi_catalog::Catalog;
use oswi_core::{Mode, Patch, ProviderKind, Role};
use oswi_storage::{ManagedPostgres, Origin, Store};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use uuid::Uuid;

#[derive(Clone)]
pub struct App {
    pub engine: Engine,
    postgres: Option<Arc<ManagedPostgres>>,
    data_dir: PathBuf,
    monitor: Arc<tokio::sync::Mutex<Option<oswi_firmware::Monitor>>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateProject {
    prompt: String,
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
    store: String,
}

#[derive(Deserialize)]
struct Upload {
    id: Uuid,
    port: String,
    hash: String,
}

#[derive(Deserialize)]
struct SerialStart {
    id: Uuid,
    port: String,
}

#[derive(Deserialize)]
struct ById {
    id: Uuid,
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
    serde_json::from_value(value).context("invalid request")
}

fn project_name(prompt: &str) -> String {
    let first = prompt.lines().next().unwrap_or(prompt).trim();
    let mut stripped = first;
    for prefix in ["design ", "build ", "create ", "make ", "an ", "a "] {
        if stripped.get(..prefix.len()).is_some_and(|s| s.eq_ignore_ascii_case(prefix)) {
            stripped = &stripped[prefix.len()..];
        }
    }
    let clause = stripped.split([',', '.', ';']).next().unwrap_or(stripped);
    let clause = clause.split(" that ").next().unwrap_or(clause);
    let clause = clause.split(" with ").next().unwrap_or(clause);
    let clause = clause.split(" using ").next().unwrap_or(clause);
    let mut words: Vec<&str> = clause.split_whitespace().take(6).collect();
    while words.last().is_some_and(|w| ["a", "an", "the", "and", "or", "of", "to", "for", "in", "on"].contains(w)) {
        words.pop();
    }
    let name: String = words.join(" ").chars().take(60).collect();
    let mut chars = name.chars();
    match chars.next() {
        Some(c) => c.to_uppercase().chain(chars).collect(),
        None => "Untitled product".into(),
    }
}

impl App {
    pub async fn boot(data_dir: &Path) -> Result<Self> {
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
        let engine = Engine::new(store, catalog, data_dir.join("workspaces")).await?;
        Ok(Self { engine, postgres, data_dir: data_dir.to_owned(), monitor: Arc::default() })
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
        Ok(match method {
            "system.status" => json!({
                "providers": oswi_providers::detect().await,
                "database": if self.postgres.is_some() { "managed" } else { "external" },
                "dataDir": self.data_dir,
                "maxConcurrentAgents": MAX_CONCURRENT_AGENTS,
                "roles": Role::ALL.map(|r| json!({ "id": r, "title": r.title() })),
            }),
            "catalog.list" => json!(self.engine.catalog.all()),
            "catalog.materials" => json!(self.engine.catalog.materials()),
            "projects.list" => json!(store.projects().await?),
            "projects.create" => {
                let new: CreateProject = params(input)?;
                let prompt = new.prompt.trim();
                if prompt.is_empty() || prompt.len() > 8_000 {
                    bail!("describe the product in 1 to 8000 characters");
                }
                let model = new.model.as_deref().map(str::trim).filter(|m| !m.is_empty());
                if let Some(m) = model
                    && !m.chars().all(|c| c.is_ascii_alphanumeric() || "-._:/[]".contains(c))
                {
                    bail!("that model name has unsupported characters");
                }
                let project = store
                    .create_project(&project_name(prompt), prompt, new.mode, new.provider, model)
                    .await?;
                self.engine.send_message(project.id, prompt.to_owned()).await?;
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
                    "project": project,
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
                    bail!("write a message of 1 to 8000 characters");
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
                    bail!("wait for your team to finish before compiling");
                }
                let report = oswi_mcp::compile_project(store, &self.engine.catalog, &self.engine.builds, by.id, Origin::default()).await?;
                json!(report)
            }
            "device.status" => {
                let by: ById = params(input)?;
                let graph = store.graph(by.id).await?;
                let fqbn = oswi_mcp::board_of(&graph, &self.engine.catalog)?;
                json!({
                    "fqbn": fqbn,
                    "hash": oswi_firmware::program_hash(&graph.firmware, fqbn),
                    "ports": oswi_firmware::list_ports().await?,
                })
            }
            "device.upload" => {
                let request: Upload = params(input)?;
                if self.engine.is_running(request.id) {
                    bail!("wait for your team to finish before uploading");
                }
                let graph = store.graph(request.id).await?;
                let fqbn = oswi_mcp::board_of(&graph, &self.engine.catalog)?;
                if oswi_firmware::program_hash(&graph.firmware, fqbn) != request.hash {
                    bail!("the program changed since you confirmed. Check it and upload again.");
                }
                self.close_monitor().await;
                oswi_firmware::upload(&graph.firmware, fqbn, &request.port, &self.engine.builds.join(request.id.to_string())).await?;
                json!(null)
            }
            "serial.start" => {
                let request: SerialStart = params(input)?;
                let graph = store.graph(request.id).await?;
                self.close_monitor().await;
                let monitor = oswi_firmware::Monitor::start(&request.port, oswi_firmware::baud_rate(&graph.firmware)).await?;
                *self.monitor.lock().await = Some(monitor);
                json!(null)
            }
            "serial.read" => {
                let after = input.get("after").and_then(Value::as_u64).unwrap_or(0);
                match self.monitor.lock().await.as_mut() {
                    Some(monitor) => json!({ "open": monitor.alive(), "lines": monitor.since(after) }),
                    None => json!({ "open": false, "lines": [] }),
                }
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
                    bail!("write a question of 1 to 2000 characters");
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
                let url = match (&link.component, link.id, &link.part) {
                    (Some(component), _, _) => oswi_mcp::store_url(&self.engine.catalog, component, &link.store),
                    (None, Some(id), Some(part)) => {
                        let graph = store.graph(id).await?;
                        graph.part(part).and_then(|p| p.bought.as_ref()).and_then(|b| oswi_mcp::search_url(&b.search, &link.store))
                    }
                    _ => None,
                }
                .context("there is no link for that part")?;
                std::process::Command::new("/usr/bin/open").arg(&url).spawn().context("could not open your browser")?;
                json!(url)
            }
            "parameters.set" => {
                let set: ParameterValue = params(input)?;
                if self.engine.is_running(set.id) {
                    bail!("wait for your team to finish before changing dimensions");
                }
                let graph = store.graph(set.id).await?;
                let parameter = graph.parameters.iter().find(|p| p.name == set.name).context("there is no such dimension")?;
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
                    bail!("wait for your team to finish before building files");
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
                    std::process::Command::new("/usr/bin/open").arg(&file).spawn().context("could not open the booklet")?;
                }
                json!(file.display().to_string())
            }
            "booklet.data" => {
                let file = self.booklet(params::<ById>(input)?.id).await?;
                json!(BASE64.encode(tokio::fs::read(&file).await?))
            }
            "files.reveal" => {
                let by: ById = params(input)?;
                let folder = self.engine.exports.join(by.id.to_string());
                if !folder.is_dir() {
                    bail!("build the files first");
                }
                std::process::Command::new("/usr/bin/open").arg(&folder).spawn().context("could not open the folder")?;
                json!(null)
            }
            "checks.run" => {
                self.engine.run_checks(params::<ById>(input)?.id).await?;
                json!(null)
            }
            other => bail!("unknown method `{other}`"),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::project_name;

    #[test]
    fn names_projects_from_prompts() {
        assert_eq!(
            project_name("Design an autonomous rover that navigates around obstacles, costs less than $100"),
            "Autonomous rover"
        );
        assert_eq!(project_name("smart plant pot"), "Smart plant pot");
        assert_eq!(project_name("A desk plant monitor with a small screen"), "Desk plant monitor");
        assert_eq!(project_name("   "), "Untitled product");
    }
}
