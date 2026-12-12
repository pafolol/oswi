use crate::layout::plan_stock;
use crate::workshop::PrintSettings;
use crate::{export, made_parts};
use anyhow::{Context, Result, bail};
use oswi_catalog::{Catalog, Family, Form, Process};
use oswi_core::graph::Part;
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
const COLLIDE: &str = include_str!("../../../tools/cad/collide.py");
const PRINTCHECK: &str = include_str!("../../../tools/cad/printcheck.py");
pub(crate) const PLATE: &str = include_str!("../../../tools/cad/plate.py");
const LIMIT: Duration = Duration::from_secs(180);
pub(crate) static ONE_AT_A_TIME: Semaphore = Semaphore::const_new(1);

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
    /// Printed parts only: measurements of the real mesh in its chosen print orientation.
    #[serde(default)]
    pub print: Option<PrintReport>,
    /// Printed parts only: size in the orientation the STL and 3MF use (x, y on the bed, z up).
    #[serde(default)]
    pub print_size_mm: Option<[f64; 3]>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrintOrientation {
    pub up: String,
    pub overhang_area_mm2: f64,
    pub contact_area_mm2: f64,
    pub bridge_span_mm: f64,
    pub size_mm: [f64; 3],
    pub fits_bed: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrintReport {
    /// Which side of the part (in design axes) points up in the exported STL/3MF: "+Y", "-Z", ...
    pub up: String,
    pub oriented_size_mm: [f64; 3],
    pub overhang_area_mm2: f64,
    pub contact_area_mm2: f64,
    pub bridge_span_mm: f64,
    pub fits_bed: Option<bool>,
    pub surface_area_mm2: f64,
    #[serde(default)]
    pub min_wall_mm: Option<f64>,
    #[serde(default)]
    pub median_wall_mm: Option<f64>,
    pub worst_overhang_mm2: f64,
    pub orientations: Vec<PrintOrientation>,
    pub overhang_deg: f64,
}

/// How to cut a part that is longer than the bed along its longest side.
#[derive(Debug, Clone, PartialEq)]
pub struct SplitPlan {
    pub length_mm: f64,
    pub pieces: usize,
    /// Distance of each cut plane from one end.
    pub cuts_mm: Vec<f64>,
}

/// `size` is the oriented size (x, y, z). The longest side goes along the longer bed side
/// (or z if the bed is taller than wide, which is never the case for common printers).
pub fn split_to_fit(size: [f64; 3], bed: [f32; 3]) -> Option<SplitPlan> {
    let bed = bed.map(f64::from);
    let long_side = bed[0].max(bed[1]);
    let length = size[0].max(size[1]);
    if length <= long_side + 1e-6 {
        return None;
    }
    let pieces = (length / long_side).ceil() as usize;
    let cuts_mm = (1..pieces).map(|k| (length * k as f64 / pieces as f64 * 10.0).round() / 10.0).collect();
    Some(SplitPlan { length_mm: length, pieces, cuts_mm })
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
    /// The printer settings this CAD run used. A different profile means a new run.
    #[serde(default)]
    pub print_settings: Option<PrintSettings>,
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

pub(crate) fn slug(text: &str) -> String {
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

/// Holes in printed parts that receive something get this much extra diameter. A hole receives
/// something when its part is joined with hardware, or its purpose names a shaft, bearing, screw or pin.
fn receives(graph: &ProductGraph, part: &Part, purpose: &str) -> bool {
    let purpose = purpose.to_lowercase();
    let named = ["eje", "shaft", "rodamiento", "bearing", "tornillo", "screw", "perno", "bolt", "pin", "pasador", "axle"].iter().any(|k| purpose.contains(k));
    named || graph.joints.iter().any(|j| (j.a == part.id || j.b == part.id) && j.hardware.is_some())
}

/// Clearance for a printed part: the printer profile value, replaced by the product parameter
/// `clearance_mm`, replaced for a part in a joint by the parameter `clearance_<joint id>`.
pub fn clearance_for(graph: &ProductGraph, part: &Part, profile_mm: f32) -> f32 {
    let parameter = |name: &str| graph.parameters.iter().find(|p| p.name == name).map(|p| p.value.clamp(0.0, 2.0));
    let global = parameter("clearance_mm").unwrap_or(profile_mm);
    graph
        .joints
        .iter()
        .filter(|j| j.a == part.id || j.b == part.id)
        .filter_map(|j| parameter(&format!("clearance_{}", j.id)))
        .fold(None, |best: Option<f32>, v| Some(best.map_or(v, |b| b.max(v))))
        .unwrap_or(global)
}

pub fn job_parts(graph: &ProductGraph, catalog: &Catalog) -> Vec<Value> {
    job_parts_with(graph, catalog, &PrintSettings::default())
}

pub fn job_parts_with(graph: &ProductGraph, catalog: &Catalog, print: &PrintSettings) -> Vec<Value> {
    let seam = seam_allowance(graph);
    made_parts(graph, catalog)
        .filter_map(|(part, material)| {
            let solid = part.solid.as_ref()?;
            let r = part.resolved.as_ref()?;
            let textile = material.family == Family::Textile;
            let printed = material.has_process(Process::FdmPrint) && material.form == Form::Filament;
            let clearance = clearance_for(graph, part, print.clearance_mm);
            let features: Vec<_> = r
                .holes
                .iter()
                .map(|h| {
                    let mut h = h.clone();
                    if printed && clearance > 0.0 && receives(graph, part, &h.purpose) {
                        h.diameter += clearance;
                        h.head_diameter = h.head_diameter.map(|d| d + clearance);
                    }
                    h
                })
                .collect();
            Some(json!({
                "id": part.id,
                "name": part.name,
                "color": solid.color.as_deref().unwrap_or(&material.color),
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
                "features": features,
                "fillet": r.fillet,
                "chamfer": r.chamfer,
                "edges": r.edges,
                "profile": r.profile,
                "wall": r.wall,
                "flat": !textile && is_flat(material.form, solid.shape, r.size),
                "print": printed,
            }))
        })
        .collect()
}

pub fn fingerprint(graph: &ProductGraph, catalog: &Catalog) -> String {
    let mut hasher = DefaultHasher::new();
    let materials: Vec<_> = made_parts(graph, catalog).map(|(p, m)| (&p.id, &p.name, &m.id)).collect();
    (WORKER, PRINTCHECK, serde_json::to_string(&(job_parts(graph, catalog), materials, &graph.joints)).unwrap_or_default()).hash(&mut hasher);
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
        let mut out = self.print_findings(graph);
        out.extend(cad.overlaps
            .iter()
            .map(|o| Finding {
                rule: "cad_overlap".into(),
                severity: Severity::Error,
                message: format!("{} y {} ocupan el mismo espacio ({:.0} mm³).", name(&o.a), name(&o.b), o.volume_mm3),
                suggestion: "Mueve una de las dos o cambia su tamaño, o agrega un agujero donde una pasa por la otra.".into(),
                parts: vec![o.a.clone(), o.b.clone()],
            }));
        out
    }

    /// Print preparation findings from the measurements of each printed part.
    fn print_findings(&self, graph: &ProductGraph) -> Vec<Finding> {
        let (Some(cad), Some(settings)) = (self.cad.as_ref(), self.print_settings.as_ref()) else { return Vec::new() };
        let unverified = |names: &[&str]| {
            let used: Vec<&str> = names.iter().copied().filter(|n| settings.defaulted.iter().any(|d| d == n)).collect();
            if used.is_empty() { String::new() } else { " Usé un valor por defecto sin verificar para tu impresora; ajústalo en tu taller.".into() }
        };
        let mut out = Vec::new();
        for report in &cad.parts {
            let (Some(print), Some(part)) = (&report.print, graph.part(&report.id)) else { continue };
            let name = part.name.as_str();
            let ids = vec![part.id.clone()];
            let mut add = |rule: &str, severity, message: String, suggestion: String| {
                out.push(Finding { rule: rule.into(), severity, message, suggestion, parts: ids.clone() });
            };
            // Under 1 mm² is tessellation noise on a curved face, not an overhang.
            if print.overhang_area_mm2 >= 1.0 {
                add(
                    "print_overhang",
                    Severity::Warning,
                    format!("{name} tiene {:.0} mm² de voladizo de más de {:.0}° aun en su mejor orientación ({} hacia arriba); necesita soportes.", print.overhang_area_mm2, settings.overhang_deg, print.up),
                    format!("Activa soportes en el laminador, o rediseña esas caras con una pendiente menor a {:.0}° respecto a la vertical o con chaflán.{}", settings.overhang_deg, unverified(&["overhang_deg"])),
                );
            }
            if print.worst_overhang_mm2 - print.overhang_area_mm2 >= 1.0 {
                add(
                    "print_orientation",
                    Severity::Info,
                    format!("Orientación de impresión de {name}: lado {} hacia arriba ({:.0} mm² de voladizo contra {:.0} mm² en la peor; {:.0} mm² apoyados en la cama). Los archivos STL y 3MF ya salen así.", print.up, print.overhang_area_mm2, print.worst_overhang_mm2, print.contact_area_mm2),
                    "Si prefieres otra orientación por la dirección de las capas, gíralo en el laminador.".into(),
                );
            }
            if print.contact_area_mm2 < 1.0 {
                add(
                    "print_first_layer",
                    Severity::Warning,
                    format!("{name} no tiene una cara plana para apoyarse en la cama: la primera capa casi no se pega."),
                    "Agrega una base plana, o imprímela con borde (brim) o soportes desde la cama.".into(),
                );
            }
            if let Some(wall) = print.min_wall_mm {
                let wall = wall as f32;
                if wall < settings.nozzle_mm {
                    add(
                        "print_thin_wall",
                        Severity::Error,
                        format!("{name} tiene una pared de unos {wall:.2} mm, más delgada que tu boquilla ({:.2} mm): no se puede imprimir.", settings.nozzle_mm),
                        format!("Engrósala a {:.1} mm o más (dos pasadas de boquilla).{}", settings.min_wall_mm, unverified(&["nozzle_mm", "min_wall_mm"])),
                    );
                } else if wall < settings.min_wall_mm {
                    add(
                        "print_thin_wall",
                        Severity::Warning,
                        format!("{name} tiene una pared de unos {wall:.2} mm; el mínimo de tu perfil es {:.1} mm, así que saldrá frágil o hueca.", settings.min_wall_mm),
                        format!("Engrósala a {:.1} mm o más. Es una estimación sobre la malla: una aleta muy pequeña podría no detectarse.{}", settings.min_wall_mm, unverified(&["min_wall_mm"])),
                    );
                }
            }
            if f64::from(settings.max_bridge_mm) < print.bridge_span_mm {
                add(
                    "print_bridge",
                    Severity::Warning,
                    format!("{name} tiene un techo plano sin apoyo de {:.0} mm de ancho; tu perfil acepta puentes de hasta {:.0} mm.", print.bridge_span_mm, settings.max_bridge_mm),
                    format!("Acórtalo, ponle un apoyo en medio, o usa soportes.{}", unverified(&["max_bridge_mm"])),
                );
            }
        }
        out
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

async fn run_worker(parts: Vec<Value>, out: &Path, print: &PrintSettings) -> Result<CadReport> {
    let line = run_python("worker.py", json!({ "out_dir": out, "parts": parts, "print": print }), out).await?;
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
    tokio::fs::write(scratch.join("collide.py"), COLLIDE).await?;
    tokio::fs::write(scratch.join("printcheck.py"), PRINTCHECK).await?;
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
    generate_with(graph, catalog, out, extra, &PrintSettings::default()).await
}

pub async fn generate_with(graph: &ProductGraph, catalog: &Catalog, out: &Path, extra: &[(&str, &str, String)], print: &PrintSettings) -> Result<Manifest> {
    let parts = job_parts_with(graph, catalog, print);
    if parts.is_empty() {
        bail!("todavía no hay piezas que fabricar");
    }
    let _turn = ONE_AT_A_TIME.acquire().await?;
    // The CAD run only depends on what the fingerprint hashes: reuse its files when nothing changed.
    let reused = read_manifest(out, graph, catalog)
        .await
        .filter(|m| !m.outdated && m.cad_error.is_none() && m.print_settings.as_ref() == Some(print))
        .and_then(|m| m.cad)
        .filter(|cad| cad.files.iter().all(|f| out.join(&f.path).is_file()));
    if reused.is_none() {
        let _ = tokio::fs::remove_dir_all(out).await;
    }
    tokio::fs::create_dir_all(out).await?;
    let out = tokio::fs::canonicalize(out).await?;

    let (cad, cad_error) = match reused {
        Some(report) => (Some(report), None),
        None => match run_worker(parts, &out, print).await {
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

    let manifest = Manifest { fingerprint: fingerprint(graph, catalog), files, cad, cad_error, outdated: false, print_settings: Some(print.clone()) };
    tokio::fs::write(out.join("manifest.json"), serde_json::to_vec_pretty(&manifest)?).await?;
    Ok(manifest)
}
