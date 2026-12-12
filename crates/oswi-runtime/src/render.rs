//! Presentation jobs: hero render, turntable, presentation sheet and AR files. Jobs run in the background,
//! report real progress (frames Blender has finished) and can be cancelled. Everything is written to a folder
//! of its own inside the project's exports; nothing leaves the machine.

use super::{App, BASE64};
use anyhow::{Context, Result, bail};
use base64::Engine as _;
use oswi_fabrication::{Make, ModelFile};
use serde::Serialize;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex};
use tokio::sync::Semaphore;
use uuid::Uuid;

static JOBS: LazyLock<Mutex<HashMap<String, Job>>> = LazyLock::new(Mutex::default);
/// One Blender at a time: two renders together would only slow each other down.
static ONE_RENDER: Semaphore = Semaphore::const_new(1);

#[derive(Clone, Serialize)]
pub struct Job {
    pub id: String,
    pub project: Uuid,
    pub kind: String,
    /// running, done, failed or cancelled
    pub state: &'static str,
    pub progress: f32,
    pub message: String,
    pub error: Option<String>,
    pub notes: Vec<String>,
    #[serde(skip)]
    handle: Option<tokio::task::AbortHandle>,
}

fn update(id: &str, change: impl FnOnce(&mut Job)) {
    if let Some(job) = JOBS.lock().unwrap().get_mut(id).filter(|j| j.state == "running") {
        change(job);
    }
}

pub fn folder(exports: &Path, project: Uuid) -> PathBuf {
    exports.join(format!("{project}-presentacion"))
}

fn models_dir() -> Option<PathBuf> {
    std::env::var_os("OSWI_MODELS_DIR")
        .map(PathBuf::from)
        .or_else(|| Some(Path::new(env!("CARGO_MANIFEST_DIR")).join("../../assets/models")))
        .filter(|p| p.is_dir())
}

/// The ready-made model of a catalog component, when this machine has the assets folder.
fn component_model(id: &str) -> Option<PathBuf> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return None;
    }
    std::fs::read_dir(models_dir()?)
        .ok()?
        .flatten()
        .map(|batch| batch.path().join(id).join(format!("{id}.glb")))
        .find(|p| p.is_file())
}

const KINDS: [(&str, &str); 6] = [("hero.png", "Render principal"), ("turntable.mp4", "Giro en video"), ("turntable.webp", "Giro animado pequeño"), ("ficha.pdf", "Hoja de presentación"), (".glb", "Modelo 3D (GLB)"), (".usdz", "Realidad aumentada (USDZ)")];

fn describe(name: &str, slug: &str) -> Option<&'static str> {
    KINDS.iter().find(|(suffix, _)| name == format!("{slug}-{suffix}") || (suffix.starts_with('.') && name == format!("{slug}{suffix}"))).map(|(_, label)| *label)
}

impl App {
    async fn presentation_context(&self, id: Uuid) -> Result<(String, oswi_core::ProductGraph, Option<oswi_fabrication::Manifest>, PathBuf)> {
        let (project, graph, _, _) = self.engine.store.snapshot(id).await?;
        let name = project.name.trim_end_matches(" using").to_owned();
        let source = self.engine.exports.join(id.to_string());
        let manifest = oswi_fabrication::read_manifest(&source, &graph, &self.engine.catalog).await;
        Ok((name, graph, manifest, source))
    }

    fn scene(&self, graph: &oswi_core::ProductGraph, source: &Path, manifest: Option<&oswi_fabrication::Manifest>) -> oswi_fabrication::SceneJob {
        let exports = self.engine.exports.clone();
        let library = move |key: &str| {
            if key.starts_with("cat-") {
                return None;
            }
            let (entry, file) = oswi_mcp::find_model(&exports, key).ok()?;
            file.is_file().then_some(ModelFile { path: file, size: Some(entry.size) })
        };
        oswi_fabrication::build_scene(graph, &self.engine.catalog, source, manifest, &library, &component_model)
    }

    fn outputs(&self, project: Uuid, slug: &str) -> Vec<Value> {
        let mut found: Vec<Value> = std::fs::read_dir(folder(&self.engine.exports, project))
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|f| {
                let name = f.file_name().to_string_lossy().into_owned();
                let label = describe(&name, slug)?;
                let meta = f.metadata().ok()?;
                let modified = meta.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs();
                Some(json!({ "name": name, "label": label, "size": meta.len(), "modified": modified }))
            })
            .collect();
        found.sort_by_key(|f| f["label"].as_str().unwrap_or_default().to_owned());
        found
    }

    pub(crate) async fn render_rpc(&self, method: &str, input: Value) -> Result<Value> {
        let project = |input: &Value| -> Result<Uuid> { input["id"].as_str().and_then(|s| s.parse().ok()).context("falta el proyecto") };
        Ok(match method {
            "render.status" => {
                let id = project(&input)?;
                let (name, graph, manifest, source) = self.presentation_context(id).await?;
                let slug = oswi_fabrication::safe_name(&name);
                let scene = self.scene(&graph, &source, manifest.as_ref());
                let job = JOBS.lock().unwrap().values().filter(|j| j.project == id).max_by_key(|j| j.id.clone()).cloned();
                json!({
                    "blender": oswi_fabrication::find_blender().is_some(),
                    "cad": oswi_fabrication::find_cad_python().is_some(),
                    "scene": scene.counts,
                    "pieces": scene.pieces.len(),
                    "outputs": self.outputs(id, &slug),
                    "job": job,
                    "turntable": { "seconds": oswi_fabrication::TURNTABLE_SECONDS, "fps": oswi_fabrication::TURNTABLE_FPS },
                })
            }
            "render.start" => self.render_start(project(&input)?, input["kind"].as_str().unwrap_or_default()).await?,
            "render.job" => {
                let id = input["job"].as_str().unwrap_or_default();
                json!(JOBS.lock().unwrap().get(id).cloned().context("ese trabajo no existe")?)
            }
            "render.cancel" => {
                let id = input["job"].as_str().unwrap_or_default();
                let mut jobs = JOBS.lock().unwrap();
                let job = jobs.get_mut(id).context("ese trabajo no existe")?;
                if job.state == "running" {
                    if let Some(handle) = job.handle.take() {
                        handle.abort();
                    }
                    job.state = "cancelled";
                    job.message = "Cancelado".into();
                }
                json!(null)
            }
            "render.image" | "render.reveal" => {
                let id = project(&input)?;
                let (name, ..) = self.presentation_context(id).await?;
                let slug = oswi_fabrication::safe_name(&name);
                let wanted = input["name"].as_str().unwrap_or_default();
                let listed = self.outputs(id, &slug);
                let file = if wanted.is_empty() {
                    folder(&self.engine.exports, id)
                } else {
                    // Only a file this module made: its name must be in the listing, so no path can sneak in.
                    if !listed.iter().any(|f| f["name"] == wanted) {
                        bail!("ese archivo no existe");
                    }
                    folder(&self.engine.exports, id).join(wanted)
                };
                if method == "render.image" {
                    if !(wanted.ends_with(".png") || wanted.ends_with(".webp")) {
                        bail!("solo se pueden ver imágenes");
                    }
                    json!({ "data": BASE64.encode(tokio::fs::read(&file).await?), "type": if wanted.ends_with(".png") { "image/png" } else { "image/webp" } })
                } else {
                    if !file.exists() {
                        bail!("primero crea algo para mostrar");
                    }
                    let mut open = std::process::Command::new("/usr/bin/open");
                    if file.is_file() {
                        open.arg("-R");
                    }
                    open.arg(&file).spawn().context("no se pudo abrir la carpeta")?;
                    json!(null)
                }
            }
            other => bail!("método desconocido `{other}`"),
        })
    }

    async fn render_start(&self, id: Uuid, kind: &str) -> Result<Value> {
        if !["hero", "turntable", "sheet", "ar"].contains(&kind) {
            bail!("no sé crear `{kind}`");
        }
        if JOBS.lock().unwrap().values().any(|j| j.project == id && j.state == "running") {
            bail!("ya hay un trabajo en marcha para este producto; espera o cancélalo");
        }
        // Refuse up front, plainly, when the tools are missing: no output is invented.
        if kind != "sheet" && oswi_fabrication::find_blender().is_none() {
            bail!("Blender no está instalado. Instálalo desde blender.org para crear renders y archivos de realidad aumentada.");
        }
        if kind == "sheet" && oswi_fabrication::find_blender().is_none() {
            bail!("Blender no está instalado: la hoja necesita el render principal.");
        }
        if oswi_fabrication::find_cad_python().is_none() {
            bail!("El motor CAD no está instalado. Ejecuta tools/cad/setup.sh una vez.");
        }
        let (name, graph, manifest, source) = self.presentation_context(id).await?;
        if graph.parts.is_empty() {
            bail!("todavía no hay piezas que mostrar");
        }
        let scene = self.scene(&graph, &source, manifest.as_ref());
        let slug = oswi_fabrication::safe_name(&name);
        let out = folder(&self.engine.exports, id);
        tokio::fs::create_dir_all(&out).await?;
        let job_id = format!("{:x}-{}", chrono::Utc::now().timestamp_millis(), kind);
        let mut notes = Vec::new();
        if scene.counts.cad_missing > 0 {
            notes.push(format!("{} piezas no tienen malla CAD al día: se muestran como cajas. Crea los archivos de fabricación primero.", scene.counts.cad_missing));
        }
        JOBS.lock().unwrap().insert(
            job_id.clone(),
            Job { id: job_id.clone(), project: id, kind: kind.to_owned(), state: "running", progress: 0.0, message: "En cola".into(), error: None, notes, handle: None },
        );
        let (this, kind, key) = (self.clone(), kind.to_owned(), job_id.clone());
        let date = chrono::Local::now().format("%Y-%m-%d").to_string();
        let task = tokio::spawn(async move {
            let report = |p: f32, m: &str| update(&key, |j| {
                j.progress = p;
                j.message = m.to_owned();
            });
            let result = async {
                let _turn = ONE_RENDER.acquire().await?;
                report(0.01, "Ensamblando las piezas reales");
                let glb = out.join(format!("{slug}.glb"));
                let summary = oswi_fabrication::assemble(&scene, &glb).await?;
                let hero = out.join(format!("{slug}-hero.png"));
                let mut extra = Vec::new();
                match kind.as_str() {
                    "hero" => oswi_fabrication::blender_make(&glb, Make::Hero { file: hero, samples: 96 }, &report).await?,
                    "turntable" => {
                        let (mp4, webp) = (out.join(format!("{slug}-turntable.mp4")), out.join(format!("{slug}-turntable.webp")));
                        oswi_fabrication::blender_make(&glb, Make::Turntable { mp4, webp, samples: 6 }, &report).await?
                    }
                    "ar" => {
                        report(0.3, "Creando el archivo para realidad aumentada");
                        if let Err(error) = oswi_fabrication::blender_make(&glb, Make::Usdz { file: out.join(format!("{slug}.usdz")) }, &report).await {
                            extra.push(format!("No se pudo crear el USDZ ({error:#}). Queda el GLB."));
                        }
                    }
                    _ => {
                        if !hero.is_file() {
                            oswi_fabrication::blender_make(&glb, Make::Hero { file: hero.clone(), samples: 96 }, &|p, m| report(p * 0.9, m)).await?;
                        }
                        report(0.92, "Armando la hoja");
                        let job = oswi_fabrication::sheet_job(&name, &graph, &this.engine.catalog, manifest.as_ref(), Some(summary.bbox_mm), &date);
                        oswi_fabrication::sheet(job, &hero, &out.join(format!("{slug}-ficha.pdf"))).await?;
                    }
                }
                anyhow::Ok(extra)
            }
            .await;
            let mut jobs = JOBS.lock().unwrap();
            if let Some(job) = jobs.get_mut(&key).filter(|j| j.state == "running") {
                match result {
                    Ok(extra) => {
                        job.state = "done";
                        job.progress = 1.0;
                        job.message = "Listo".into();
                        job.notes.extend(extra);
                    }
                    Err(error) => {
                        job.state = "failed";
                        job.message = "No se pudo".into();
                        job.error = Some(format!("{error:#}"));
                    }
                }
            }
        });
        if let Some(job) = JOBS.lock().unwrap().get_mut(&job_id) {
            job.handle = Some(task.abort_handle());
        }
        Ok(json!({ "job": job_id }))
    }
}

#[cfg(test)]
mod tests {
    use super::describe;

    #[test]
    fn only_files_this_module_names_are_served() {
        assert!(describe("mesa-hero.png", "mesa").is_some());
        assert!(describe("mesa.usdz", "mesa").is_some());
        assert!(describe("mesa.glb", "mesa").is_some());
        assert!(describe("../mesa-hero.png", "mesa").is_none());
        assert!(describe("manifest.json", "mesa").is_none());
        assert!(describe("otra-hero.png", "mesa").is_none());
        assert!(describe(".work-blender-1", "mesa").is_none());
    }
}
