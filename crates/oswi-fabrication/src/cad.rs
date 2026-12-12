use crate::layout::plan_stock;
use crate::{export, made_parts};
use anyhow::{Context, Result, bail};
use oswi_catalog::{Catalog, Family, Form};
use oswi_core::{Finding, ProductGraph, Severity};
use oswi_core::fabrication::SolidShape;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;
use tokio::process::Command;
use tokio::sync::Semaphore;

const WORKER: &str = include_str!("../../../tools/cad/worker.py");
const BOOKLET: &str = include_str!("../../../tools/cad/booklet.py");
pub(crate) const PLATE: &str = include_str!("../../../tools/cad/plate.py");
const LIMIT: Duration = Duration::from_secs(180);
static ONE_AT_A_TIME: Semaphore = Semaphore::const_new(1);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileEntry {
    pub path: String,
    pub kind: String,
    #[serde(default)]
    pub part: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PartReport {
    pub id: String,
    pub valid: bool,
    pub volume_mm3: f64,
    pub size_mm: [f64; 3],
    pub warnings: Vec<String>,
    /// Sweeps only: length of the centre line as the CAD built it.
    #[serde(default)]
    pub path_length_mm: Option<f64>,
    /// Printed parts only: size in the orientation the STL and 3MF use (x, y on the bed, z up).
    #[serde(default)]
    pub print_size_mm: Option<[f64; 3]>,
}

/// One piece laid out on a fabric sheet, sizes include the seam allowance.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PatternPiece {
    pub part: String,
    pub label: String,
    pub width_mm: f64,
    pub height_mm: f64,
    /// Size of the finished piece (the sewing line), without seam allowance.
    #[serde(default)]
    pub sew_width_mm: Option<f64>,
    #[serde(default)]
    pub sew_height_mm: Option<f64>,
    /// True when the piece comes from a surface that cannot be flattened exactly.
    pub approximate: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PatternSheet {
    pub fabric: String,
    pub fabric_width_mm: f64,
    pub length_used_mm: f64,
    pub pieces: Vec<PatternPiece>,
}

/// Textile flat patterns: seam allowance, the nests on the fabric width and honest notes.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PatternReport {
    pub seam_allowance_mm: f64,
    pub sheets: Vec<PatternSheet>,
    pub notes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Overlap {
    pub a: String,
    pub b: String,
    pub volume_mm3: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CadReport {
    pub files: Vec<FileEntry>,
    pub parts: Vec<PartReport>,
    pub overlaps: Vec<Overlap>,
    pub step_solids: usize,
    #[serde(default)]
    pub patterns: Option<PatternReport>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Manifest {
    pub fingerprint: String,
    pub files: Vec<FileEntry>,
    pub cad: Option<CadReport>,
    pub cad_error: Option<String>,
    #[serde(default)]
    pub outdated: bool,
}

fn home() -> Result<PathBuf> {
    std::env::var_os("HOME").map(PathBuf::from).context("no está definida la variable HOME")
}

pub fn find_cad_python() -> Option<PathBuf> {
    if let Some(path) = std::env::var_os("OSWI_CAD_PYTHON").map(PathBuf::from) {
        return path.is_file().then_some(path);
    }
    let path = home().ok()?.join("Library/Application Support/dev.oswi.desktop/cad/venv/bin/python");
    path.is_file().then_some(path)
}

fn slug(text: &str) -> String {
    let cleaned: String = text.chars().map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' }).collect();
    let joined = cleaned.split('-').filter(|s| !s.is_empty()).collect::<Vec<_>>().join("-");
    joined.chars().take(40).collect()
}

/// A part gets a DXF outline when its thickness axis is clear: a sheet box, or a profiled
/// extrusion no thicker than half its shorter outline side (the outline is the profile).
pub fn is_flat(form: Form, shape: SolidShape, size: [f32; 3]) -> bool {
    match shape {
        SolidShape::Box => form == Form::Sheet,
        SolidShape::Extrusion => size[2] <= size[0].min(size[1]) / 2.0,
        _ => false,
    }
}

/// Seam allowance for textile patterns: the parameter `seam_allowance` (mm), else 10 mm.
pub const DEFAULT_SEAM_MM: f32 = 10.0;

pub fn seam_allowance(graph: &ProductGraph) -> f32 {
    graph.parameters.iter().find(|p| p.name == "seam_allowance").map_or(DEFAULT_SEAM_MM, |p| p.value.clamp(0.0, 50.0))
}

pub fn job_parts(graph: &ProductGraph, catalog: &Catalog) -> Vec<Value> {
    let seam = seam_allowance(graph);
    made_parts(graph, catalog)
        .filter_map(|(part, material)| {
            let solid = part.solid.as_ref()?;
            let r = part.resolved.as_ref()?;
            let textile = material.family == Family::Textile;
            Some(json!({
                "id": part.id,
                "name": part.name,
                "color": material.color,
                "material_name": material.name,
                "textile": textile,
                "fabric": textile.then(|| material.id.clone()),
                "fabric_width": material.width_mm.filter(|_| textile),
                "seam_allowance_mm": textile.then_some(seam),
                "path": r.path,
                "smooth": r.smooth,
                "section": r.section,
                "sections": r.sections,
                "file": format!("{}-{}", part.id, slug(&part.name)),
                "shape": solid.shape,
                "size": r.size,
                "position": r.position,
                "rotation": part.rotation,
                "features": r.holes,
                "fillet": r.fillet,
                "chamfer": r.chamfer,
                "edges": r.edges,
                "profile": r.profile,
                "wall": r.wall,
                "flat": !textile && is_flat(material.form, solid.shape, r.size),
                "print": material.form == Form::Filament,
            }))
        })
        .collect()
}

pub fn fingerprint(graph: &ProductGraph, catalog: &Catalog) -> String {
    let mut hasher = DefaultHasher::new();
    let materials: Vec<_> = made_parts(graph, catalog).map(|(p, m)| (&p.id, &p.name, &m.id)).collect();
    (WORKER, serde_json::to_string(&(job_parts(graph, catalog), materials, &graph.joints)).unwrap_or_default()).hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

pub async fn read_manifest(out: &Path, graph: &ProductGraph, catalog: &Catalog) -> Option<Manifest> {
    let text = tokio::fs::read_to_string(out.join("manifest.json")).await.ok()?;
    let mut manifest: Manifest = serde_json::from_str(&text).ok()?;
    manifest.outdated = manifest.fingerprint != fingerprint(graph, catalog);
    Some(manifest)
}

impl Manifest {
    pub fn findings(&self, graph: &ProductGraph) -> Vec<Finding> {
        let Some(cad) = self.cad.as_ref().filter(|_| !self.outdated) else { return Vec::new() };
        let name = |id: &str| graph.part(id).map_or_else(|| id.to_owned(), |p| p.name.clone());
        cad.overlaps
            .iter()
            .map(|o| Finding {
                rule: "cad_overlap".into(),
                severity: Severity::Error,
                message: format!("{} y {} ocupan el mismo espacio ({:.0} mm³).", name(&o.a), name(&o.b), o.volume_mm3),
                suggestion: "Mueve una de las dos o cambia su tamaño, o agrega un agujero donde una pasa por la otra.".into(),
                parts: vec![o.a.clone(), o.b.clone()],
            })
            .collect()
    }
}

fn quote(p: &Path) -> String {
    format!("\"{}\"", p.display().to_string().replace('\\', "\\\\").replace('"', "\\\""))
}

fn sandbox_profile(home: &Path, readable: &[&Path], writable: &Path) -> String {
    let reads: String = readable.iter().map(|p| format!(" (subpath {})", quote(p))).collect();
    format!(
        "(version 1)\n(allow default)\n(deny network*)\n(deny file-read-data (subpath {}))\n(allow file-read-data{reads})\n(deny file-write*)\n(allow file-write* (subpath {}) (literal \"/dev/null\"))\n",
        quote(home),
        quote(writable),
    )
}

struct KillGroup(Option<u32>);

impl Drop for KillGroup {
    fn drop(&mut self) {
        if let Some(pid) = self.0 {
            unsafe {
                libc::killpg(pid as libc::pid_t, libc::SIGKILL);
            }
        }
    }
}

async fn run_worker(parts: Vec<Value>, out: &Path) -> Result<CadReport> {
    let line = run_python("worker.py", json!({ "out_dir": out, "parts": parts }), out).await?;
    Ok(serde_json::from_str(&line)?)
}

pub fn booklet_key(job: &Value) -> String {
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    (BOOKLET, job.to_string()).hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

pub async fn booklet(mut job: Value, out: &Path) -> Result<PathBuf> {
    let _turn = ONE_AT_A_TIME.acquire().await?;
    tokio::fs::create_dir_all(out).await?;
    let out = tokio::fs::canonicalize(out).await?;
    job["out_dir"] = json!(out);
    run_python("booklet.py", job, &out).await.map_err(|error| {
        if format!("{error:#}").contains("No module named 'reportlab'") {
            anyhow::anyhow!("Al cuadernillo le falta una librería. Vuelve a ejecutar tools/cad/setup.sh.")
        } else {
            error
        }
    })?;
    Ok(out.join("booklet.pdf"))
}

/// Draws the whole product to a PNG so it can be looked at.
pub async fn picture(mut job: Value, out: &Path) -> Result<PathBuf> {
    let _turn = ONE_AT_A_TIME.acquire().await?;
    tokio::fs::create_dir_all(out).await?;
    let out = tokio::fs::canonicalize(out).await?;
    job["out_dir"] = json!(out);
    job["picture"] = json!(true);
    run_python("booklet.py", job, &out).await?;
    let png = out.join("picture.png");
    let status = Command::new("/usr/bin/sips")
        .args(["-s", "format", "png"])
        .arg(out.join("picture.pdf"))
        .arg("--out")
        .arg(&png)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .await?;
    if !status.success() {
        bail!("could not turn the drawing into a picture");
    }
    Ok(png)
}

pub(crate) async fn run_python(script: &str, input: Value, out: &Path) -> Result<String> {
    let python = find_cad_python().context("El motor CAD no está instalado. Ejecuta tools/cad/setup.sh una vez.")?;
    let venv = python.parent().and_then(Path::parent).context("el motor CAD está en una ubicación inesperada")?;
    let interpreter = tokio::fs::canonicalize(&python).await?;
    let runtime = interpreter.parent().and_then(Path::parent).context("Python está en una ubicación inesperada")?;
    let scratch = out.join(".work");
    tokio::fs::create_dir_all(&scratch).await?;
    let worker = scratch.join(script);
    let job = scratch.join("job.json");
    tokio::fs::write(scratch.join("worker.py"), WORKER).await?;
    tokio::fs::write(scratch.join("booklet.py"), BOOKLET).await?;
    tokio::fs::write(scratch.join("plate.py"), PLATE).await?;
    tokio::fs::write(&job, serde_json::to_vec(&input)?).await?;

    let home = home()?;
    let child = Command::new("/usr/bin/sandbox-exec")
        .arg("-p")
        .arg(sandbox_profile(&home, &[venv, runtime, out], out))
        .arg(&python)
        .arg("-I")
        .arg("-B")
        .arg(&worker)
        .arg(&job)
        .current_dir(&scratch)
        .env_clear()
        .env("HOME", &scratch)
        .env("TMPDIR", &scratch)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .process_group(0)
        .kill_on_drop(true)
        .spawn()
        .context("no se pudo iniciar el motor CAD")?;
    let mut group = KillGroup(child.id());
    let output = tokio::time::timeout(LIMIT, child.wait_with_output()).await.context("el motor CAD tardó demasiado")??;
    group.0 = None;
    let _ = tokio::fs::remove_dir_all(&scratch).await;
    if !output.status.success() {
        let error = String::from_utf8_lossy(&output.stderr).replace(&home.display().to_string(), "~");
        let tail: Vec<&str> = error.lines().rev().take(6).collect();
        bail!("el motor CAD falló: {}", tail.into_iter().rev().collect::<Vec<_>>().join(" | "));
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let line = text.lines().rev().find(|l| l.starts_with('{')).context("el motor CAD no devolvió nada")?;
    Ok(line.to_owned())
}

pub async fn generate(graph: &ProductGraph, catalog: &Catalog, out: &Path, extra: &[(&str, &str, String)]) -> Result<Manifest> {
    let parts = job_parts(graph, catalog);
    if parts.is_empty() {
        bail!("todavía no hay piezas que fabricar");
    }
    let _turn = ONE_AT_A_TIME.acquire().await?;
    // The CAD run only depends on what the fingerprint hashes: reuse its files when nothing changed.
    let reused = read_manifest(out, graph, catalog)
        .await
        .filter(|m| !m.outdated && m.cad_error.is_none())
        .and_then(|m| m.cad)
        .filter(|cad| cad.files.iter().all(|f| out.join(&f.path).is_file()));
    if reused.is_none() {
        let _ = tokio::fs::remove_dir_all(out).await;
    }
    tokio::fs::create_dir_all(out).await?;
    let out = tokio::fs::canonicalize(out).await?;

    let (cad, cad_error) = match reused {
        Some(report) => (Some(report), None),
        None => match run_worker(parts, &out).await {
            Ok(report) => (Some(report), None),
            Err(error) => (None, Some(format!("{error:#}"))),
        },
    };
    let mut files = cad.as_ref().map_or_else(Vec::new, |c| c.files.clone());
    let plan = crate::plan(graph, catalog);
    let mut documents = vec![
        ("cut-list.csv", "csv", export::cut_list_csv(&plan.cuts)),
        ("build-guide.md", "guide", export::build_guide(&plan)),
    ];
    let (_, stock) = plan_stock(graph, catalog);
    if stock.iter().any(|s| !s.pieces.is_empty()) {
        documents.push(("cut-layout.svg", "svg", export::layout_svg(&stock)));
    }
    documents.extend(extra.iter().cloned());
    for (name, kind, content) in documents {
        tokio::fs::write(out.join(name), content).await?;
        files.push(FileEntry { path: name.into(), kind: kind.into(), part: None });
    }

    let manifest = Manifest { fingerprint: fingerprint(graph, catalog), files, cad, cad_error, outdated: false };
    tokio::fs::write(out.join("manifest.json"), serde_json::to_vec_pretty(&manifest)?).await?;
    Ok(manifest)
}
