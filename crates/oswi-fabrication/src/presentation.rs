//! Renders, a presentation sheet and AR files of the real product. The scene is assembled here from the
//! per-part CAD meshes at their graph positions (never from the screen), then Blender (Cycles, no network, a
//! scratch folder to write in) and the CAD engine's Python (reportlab, Pillow) make the pictures.

use crate::cad::Manifest;
use crate::find_blender;
use anyhow::{Context as _, Result, bail};
use oswi_catalog::{Catalog, Family, Shape};
use oswi_core::{Category, ProductGraph};
use serde::Serialize;
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt as _, BufReader};
use tokio::process::Command;

const ASSEMBLE: &str = include_str!("../../../tools/render/assemble.py");
const STUDIO: &str = include_str!("../../../tools/render/studio.py");
const SHEET: &str = include_str!("../../../tools/render/sheet.py");
const FRAMES: &str = include_str!("../../../tools/render/frames.py");

pub const TURNTABLE_SECONDS: u32 = 6;
pub const TURNTABLE_FPS: u32 = 24;

/// Progress callback: a fraction between 0 and 1 and a short plain-Spanish line about what is happening.
pub type Report<'a> = &'a (dyn Fn(f32, &str) + Send + Sync);

/// A model file the scene can use for a part: the file and the size in mm it was modelled at.
pub struct ModelFile {
    pub path: PathBuf,
    pub size: Option<[f32; 3]>,
}

/// What the scene is made of, and from what.
#[derive(Debug, Clone, Default, Serialize)]
pub struct SceneCounts {
    /// Real CAD meshes of made parts.
    pub cad: usize,
    /// Ready-made models (catalog components, library models).
    pub models: usize,
    /// Plain boxes and cylinders standing in for a part that has no mesh.
    pub stand_ins: usize,
    /// Made parts whose CAD mesh is missing or out of date (a subset of `stand_ins`).
    pub cad_missing: usize,
}

pub struct SceneJob {
    pub pieces: Vec<Value>,
    pub files: Vec<(String, PathBuf)>,
    pub counts: SceneCounts,
}

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
pub struct SceneSummary {
    pub objects: usize,
    pub bbox_mm: [[f64; 3]; 2],
}

/// A file name that is safe to create anywhere: ASCII letters, digits and hyphens only.
pub fn safe_name(text: &str) -> String {
    let cleaned: String = text.chars().map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' }).collect();
    let joined = cleaned.split('-').filter(|s| !s.is_empty()).collect::<Vec<_>>().join("-");
    let short: String = joined.chars().take(40).collect();
    if short.is_empty() { "producto".into() } else { short }
}

fn primitive(shape: Shape, size: [f32; 3], color: &str, id: &str, position: [f32; 3], rotation: [f32; 3]) -> Value {
    json!({ "id": id, "shape": if shape == Shape::Cylinder { "cylinder" } else { "box" }, "size": size, "color": color, "position": position, "rotation": rotation })
}

/// Lays the product's parts out as pieces for `assemble.py`. `manifest` must be current for the graph for the
/// CAD meshes to be used (the same rule the viewer follows); `library` finds a model made for a part and
/// `component_model` finds the ready-made model of a catalog component, if this machine has it.
pub fn build_scene(
    graph: &ProductGraph,
    catalog: &Catalog,
    folder: &Path,
    manifest: Option<&Manifest>,
    library: &dyn Fn(&str) -> Option<ModelFile>,
    component_model: &dyn Fn(&str) -> Option<PathBuf>,
) -> SceneJob {
    let manifest = manifest.filter(|m| !m.outdated && m.cad_error.is_none());
    let mut job = SceneJob { pieces: Vec::new(), files: Vec::new(), counts: SceneCounts::default() };
    let add_file = |job: &mut SceneJob, path: PathBuf| {
        let name = format!("m{}.glb", job.files.len());
        job.files.push((name.clone(), path));
        name
    };
    for part in &graph.parts {
        let rotation = part.rotation;
        if let Some(solid) = &part.solid {
            let material = catalog.material(&solid.material);
            let position = part.resolved.as_ref().map_or(part.position, |r| r.position);
            let entry = manifest.and_then(|m| m.files.iter().find(|f| f.kind == "glb" && f.part.as_deref() == Some(&part.id)));
            let file = entry
                .filter(|e| oswi_core::graph::is_safe_relative_path(&e.path) && !e.path.contains('/') && e.path.ends_with(".glb"))
                .map(|e| folder.join(&e.path))
                .filter(|p| p.is_file());
            let family = material.map(|m| match m.family {
                Family::Wood => "wood",
                Family::Metal => "metal",
                Family::Plastic => "plastic",
                Family::Textile => "textile",
            });
            match file {
                Some(path) => {
                    let name = add_file(&mut job, path);
                    job.pieces.push(json!({ "id": part.id, "mesh": name, "position": position, "rotation": rotation, "family": family, "material_name": material.map(|m| m.name.clone()) }));
                    job.counts.cad += 1;
                }
                None => {
                    let size = part.resolved.as_ref().map_or([100.0; 3], |r| r.size);
                    let mut piece = primitive(Shape::Box, size, material.map_or("#b0b0b0", |m| m.color.as_str()), &part.id, position, rotation);
                    piece["family"] = json!(family);
                    job.pieces.push(piece);
                    job.counts.stand_ins += 1;
                    job.counts.cad_missing += 1;
                }
            }
            continue;
        }
        if let (Some(key), Some(custom)) = (part.model.as_deref(), part.custom.as_ref())
            && let Some(found) = library(key)
        {
            let name = add_file(&mut job, found.path);
            job.pieces.push(json!({ "id": part.id, "mesh": name, "position": part.position, "rotation": rotation, "fit": found.size.map(|_| custom.size), "own": found.size }));
            job.counts.models += 1;
            continue;
        }
        if let Some(component) = part.catalog_id.as_deref().and_then(|id| catalog.get(id)) {
            if let Some(path) = component_model(&component.id) {
                let name = add_file(&mut job, path);
                job.pieces.push(json!({ "id": part.id, "mesh": name, "position": part.position, "rotation": rotation }));
                job.counts.models += 1;
            } else {
                for (i, p) in component.geometry.iter().enumerate() {
                    let mut piece = primitive(p.shape, p.size, &p.color, &format!("{}-{i}", part.id), part.position, rotation);
                    piece["local_position"] = json!(p.position);
                    piece["local_rotation"] = json!(p.rotation);
                    piece["centred"] = json!(true);
                    piece["metal"] = json!(p.metal);
                    job.pieces.push(piece);
                    job.counts.stand_ins += 1;
                }
            }
            continue;
        }
        if let Some(custom) = &part.custom {
            job.pieces.push(primitive(custom.shape, custom.size, &custom.color, &part.id, part.position, rotation));
            job.counts.stand_ins += 1;
        }
    }
    job
}

fn quote(p: &Path) -> String {
    serde_json::to_string(&p.display().to_string()).unwrap_or_default()
}

struct Scratch(PathBuf);

impl Scratch {
    async fn new(folder: &Path, tag: &str) -> Result<Self> {
        tokio::fs::create_dir_all(folder).await?;
        let folder = tokio::fs::canonicalize(folder).await?;
        let path = folder.join(format!(".work-{tag}"));
        let _ = tokio::fs::remove_dir_all(&path).await;
        tokio::fs::create_dir_all(&path).await?;
        Ok(Self(path))
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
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

fn home() -> Result<PathBuf> {
    std::env::var_os("HOME").map(PathBuf::from).context("no está definida la variable HOME")
}

/// Runs a command in the macOS sandbox: no network, writes only inside `scratch`. Dropping the future kills it.
async fn sandboxed(command: Command, scratch: &Path, readable: &[PathBuf], limit: Duration, mut on_line: impl FnMut(&str)) -> Result<String> {
    let home = home()?;
    let reads: String = readable.iter().map(|p| format!(" (subpath {})", quote(p))).collect();
    let profile = format!(
        "(version 1)\n(allow default)\n(deny network*)\n(deny file-read-data (subpath {}))\n(allow file-read-data (subpath {}){reads})\n(deny file-write*)\n(allow file-write* (subpath {}) (literal \"/dev/null\"))\n",
        quote(&home),
        quote(scratch),
        quote(scratch)
    );
    let program = command.as_std().get_program().to_owned();
    let args: Vec<_> = command.as_std().get_args().map(ToOwned::to_owned).collect();
    let mut wrapped = Command::new("/usr/bin/sandbox-exec");
    wrapped.arg("-p").arg(profile).arg(program).args(args);
    wrapped
        .current_dir(scratch)
        .env_clear()
        .env("HOME", scratch)
        .env("TMPDIR", scratch)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .process_group(0)
        .kill_on_drop(true);
    let mut child = wrapped.spawn().context("no se pudo iniciar el programa")?;
    let _group = KillGroup(child.id());
    let stdout = child.stdout.take().context("sin salida")?;
    let mut stderr = child.stderr.take().context("sin errores")?;
    let errors = tokio::spawn(async move {
        let mut text = String::new();
        let _ = tokio::io::AsyncReadExt::read_to_string(&mut stderr, &mut text).await;
        text
    });
    let mut lines = BufReader::new(stdout).lines();
    let mut seen = String::new();
    let run = async {
        while let Some(line) = lines.next_line().await? {
            on_line(&line);
            seen.push_str(&line);
            seen.push('\n');
        }
        child.wait().await
    };
    let status = tokio::time::timeout(limit, run).await.context("tardó demasiado")??;
    let error_text = errors.await.unwrap_or_default();
    if !status.success() {
        let log = format!("{seen}{error_text}").replace(&home.display().to_string(), "~");
        let reason = log.lines().rev().find(|l| l.contains("rror")).unwrap_or("error desconocido").to_owned();
        bail!("{reason}");
    }
    Ok(seen)
}

fn cad_python() -> Result<(PathBuf, Vec<PathBuf>)> {
    let python = crate::find_cad_python().context("El motor CAD no está instalado. Ejecuta tools/cad/setup.sh una vez.")?;
    let venv = python.parent().and_then(Path::parent).context("el motor CAD está en una ubicación inesperada")?.to_owned();
    let interpreter = std::fs::canonicalize(&python)?;
    let runtime = interpreter.parent().and_then(Path::parent).context("Python está en una ubicación inesperada")?.to_owned();
    Ok((python, vec![venv, runtime]))
}

async fn python(script: &str, source: &str, scratch: &Path, job: Value, limit: Duration) -> Result<String> {
    let (python, readable) = cad_python()?;
    tokio::fs::write(scratch.join(script), source).await?;
    tokio::fs::write(scratch.join("job.json"), serde_json::to_vec(&job)?).await?;
    let mut command = Command::new(python);
    command.arg("-I").arg("-B").arg(scratch.join(script)).arg(scratch.join("job.json"));
    sandboxed(command, scratch, &readable, limit, |_| {}).await
}

/// Assembles the product into one glTF in metres (y up), written to `out`.
pub async fn assemble(scene: &SceneJob, out: &Path) -> Result<SceneSummary> {
    if scene.pieces.is_empty() {
        bail!("todavía no hay piezas que mostrar");
    }
    let folder = out.parent().context("falta la carpeta")?;
    let scratch = Scratch::new(folder, &format!("assemble-{}", std::process::id())).await?;
    for (name, source) in &scene.files {
        tokio::fs::copy(source, scratch.0.join(name)).await.with_context(|| format!("no se pudo leer la malla {name}"))?;
    }
    let text = python("assemble.py", ASSEMBLE, &scratch.0, json!({ "out": "product.glb", "pieces": scene.pieces }), Duration::from_secs(120)).await?;
    let line = text.lines().rev().find(|l| l.starts_with('{')).context("el ensamblado no devolvió resultado")?;
    let summary: SceneSummary = serde_json::from_str(line)?;
    tokio::fs::rename(scratch.0.join("product.glb"), out).await?;
    Ok(summary)
}

pub enum Make {
    Hero { file: PathBuf, samples: u32 },
    Turntable { mp4: PathBuf, webp: PathBuf, samples: u32 },
    Usdz { file: PathBuf },
}

fn require_blender(found: Option<PathBuf>) -> Result<PathBuf> {
    found.context("Blender no está instalado. Instálalo desde blender.org para crear renders y archivos de realidad aumentada.")
}

/// Runs Blender on the assembled glTF. Fails plainly when Blender is not installed.
pub async fn blender(glb: &Path, what: Make, report: Report<'_>) -> Result<()> {
    let blender = require_blender(find_blender())?;
    let folder = match &what {
        Make::Hero { file, .. } | Make::Usdz { file } => file.parent(),
        Make::Turntable { mp4, .. } => mp4.parent(),
    }
    .context("falta la carpeta")?;
    let scratch = Scratch::new(folder, &format!("blender-{}", std::process::id())).await?;
    let work = scratch.0.clone();
    tokio::fs::copy(glb, work.join("product.glb")).await.context("primero hay que ensamblar el producto")?;
    tokio::fs::write(work.join("studio.py"), STUDIO).await?;
    let frames = TURNTABLE_SECONDS * TURNTABLE_FPS;
    let (job, finals, limit): (Value, Vec<(&str, &Path)>, u64) = match &what {
        Make::Hero { file, samples } => (json!({ "mode": "hero", "file": work.join("hero.png"), "samples": samples, "width": 1800, "aspect": 1.6 }), vec![("hero.png", file)], 1800),
        Make::Turntable { mp4, samples, .. } => {
            tokio::fs::create_dir_all(work.join("frames")).await?;
            (json!({ "mode": "turntable", "file": work.join("turntable.mp4"), "samples": samples, "width": 960, "aspect": 16.0 / 9.0, "frames": frames, "fps": TURNTABLE_FPS }), vec![("turntable.mp4", mp4)], 7200)
        }
        Make::Usdz { file } => (json!({ "mode": "usdz", "file": work.join("product.usdz") }), vec![("product.usdz", file)], 300),
    };
    tokio::fs::write(work.join("job.json"), serde_json::to_vec(&job)?).await?;
    report(0.02, "Preparando la escena");
    let mut command = Command::new(&blender);
    command
        .args(["--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1", "--python"])
        .arg(work.join("studio.py"))
        .arg("--")
        .arg(work.join("job.json"))
        .arg(work.join("product.glb"))
        .arg(work.join("frames"));
    let progress = |line: &str| {
        if let Some(rest) = line.strip_prefix("OSWI-PROGRESS ")
            && let Some((a, b)) = rest.split_once('/')
            && let (Ok(a), Ok(b)) = (a.trim().parse::<f32>(), b.trim().parse::<f32>())
            && b > 0.0
        {
            report(0.05 + 0.85 * a / b, &format!("Cuadro {a:.0} de {b:.0}"));
        }
    };
    if matches!(what, Make::Hero { .. }) {
        report(0.1, "Renderizando con Cycles");
    }
    let log = sandboxed(command, &work, &[], Duration::from_secs(limit), progress).await.context("Blender no pudo terminar")?;
    if !log.contains("OSWI-DONE") {
        bail!("Blender terminó sin crear el resultado");
    }
    if let Make::Turntable { webp, .. } = &what {
        report(0.92, "Creando la animación pequeña");
        python("frames.py", FRAMES, &work, json!({ "frames": "frames", "out": "turntable.webp", "width": 480, "fps": TURNTABLE_FPS, "step": 2 }), Duration::from_secs(180)).await?;
        tokio::fs::rename(work.join("turntable.webp"), webp).await?;
    }
    for (name, target) in finals {
        let made = work.join(name);
        if !made.is_file() {
            bail!("Blender no creó {name}");
        }
        tokio::fs::rename(&made, target).await?;
    }
    report(1.0, "Listo");
    Ok(())
}

fn category_name(c: Category) -> &'static str {
    match c {
        Category::Furniture => "Mueble",
        Category::Printed => "Impreso en 3D",
        Category::Mechanism => "Mecanismo",
        Category::Electronics => "Electrónica",
        Category::Textile => "Textil",
        Category::Metalwork => "Metal",
    }
}

/// The honest status badges: nothing here is claimed beyond what the program checked.
pub fn badges(graph: &ProductGraph, catalog: &Catalog, manifest: Option<&Manifest>) -> Vec<Value> {
    let mut out = vec![json!({ "tone": "ok", "label": "Diseñado", "note": "Hecho a partir del diseño del producto." })];
    let checked = manifest.filter(|m| !m.outdated && m.cad_error.is_none()).and_then(|m| m.cad.as_ref());
    out.push(match checked {
        Some(cad) if cad.parts.iter().all(|p| p.valid) && cad.overlaps.is_empty() => {
            json!({ "tone": "ok", "label": "Verificado por el programa", "note": "Piezas CAD válidas y sin cruces." })
        }
        Some(_) => json!({ "tone": "warn", "label": "Con avisos", "note": "El CAD encontró piezas inválidas o que se cruzan." }),
        None => json!({ "tone": "warn", "label": "Sin verificar", "note": "Faltan los archivos de fabricación al día." }),
    });
    let unverified = graph
        .parts
        .iter()
        .filter(|p| p.catalog_id.as_deref().and_then(|id| catalog.get(id)).is_some_and(|c| matches!(c.verification, oswi_catalog::Verification::Unverified)))
        .count();
    if unverified > 0 {
        out.push(json!({ "tone": "warn", "label": "Piezas sin verificar", "note": format!("{unverified} compradas con datos sin revisar.") }));
    }
    out.push(json!({ "tone": "todo", "label": "Tienes que probarlo", "note": "Nada se ha probado en físico." }));
    out
}

/// The data for the presentation sheet.
pub fn sheet_job(name: &str, graph: &ProductGraph, catalog: &Catalog, manifest: Option<&Manifest>, bbox_mm: Option<[[f64; 3]; 2]>, date: &str) -> Value {
    let categories: Vec<_> = graph.categories(catalog).into_iter().map(category_name).collect();
    let mut dimensions: Vec<(String, String)> = Vec::new();
    if let Some([low, high]) = bbox_mm {
        dimensions.push(("Tamaño total".into(), format!("{:.0} × {:.0} × {:.0} mm", high[0] - low[0], high[2] - low[2], high[1] - low[1])));
    }
    for p in graph.parameters.iter().take(10) {
        dimensions.push((p.label.clone(), format!("{} mm", (p.value * 10.0).round() / 10.0)));
    }
    let mut groups: Vec<(String, usize)> = Vec::new();
    let mut count = |label: String| match groups.iter_mut().find(|(l, _)| *l == label) {
        Some(g) => g.1 += 1,
        None => groups.push((label, 1)),
    };
    for part in &graph.parts {
        if let Some(material) = part.solid.as_ref().and_then(|s| catalog.material(&s.material)) {
            count(material.name.clone());
        } else if let Some(component) = part.catalog_id.as_deref().and_then(|id| catalog.get(id)) {
            count(component.name.clone());
        } else {
            count(part.name.clone());
        }
    }
    let materials: Vec<(String, String)> = groups.into_iter().map(|(l, n)| (l, format!("{n} {}", if n == 1 { "pieza" } else { "piezas" }))).collect();
    json!({
        "name": name,
        "category": if categories.is_empty() { "Producto".to_owned() } else { categories.join(" · ") },
        "badges": badges(graph, catalog, manifest),
        "dimensions": dimensions,
        "materials": materials,
        "footer": format!("Hecho con OSWI el {date}. Los renders son una imagen del diseño, no una foto del producto terminado."),
    })
}

/// Writes the one-page PDF. `hero` must be a PNG made for this product.
pub async fn sheet(mut job: Value, hero: &Path, out: &Path) -> Result<()> {
    let folder = out.parent().context("falta la carpeta")?;
    let scratch = Scratch::new(folder, &format!("sheet-{}", std::process::id())).await?;
    tokio::fs::copy(hero, scratch.0.join("hero.png")).await.context("primero crea el render principal")?;
    job["hero"] = json!("hero.png");
    job["out"] = json!("sheet.pdf");
    python("sheet.py", SHEET, &scratch.0, job, Duration::from_secs(120)).await?;
    tokio::fs::rename(scratch.0.join("sheet.pdf"), out).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn graph() -> ProductGraph {
        let part = |id: &str, size: [f32; 3], position: [f32; 3], rotation: [f32; 3]| {
            json!({ "id": id, "name": id, "catalog_id": null, "custom": { "shape": "box", "size": size, "color": "#aa8855" }, "position": position, "rotation": rotation })
        };
        serde_json::from_value(json!({
            "requirements": [], "assumptions": [], "wires": [], "firmware": [],
            "parts": [
                part("a", [100.0, 200.0, 100.0], [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]),
                part("b", [100.0, 200.0, 100.0], [500.0, 0.0, 0.0], [0.0, 0.0, 90.0]),
            ]
        }))
        .unwrap()
    }

    #[test]
    fn names_are_plain_ascii_and_never_paths() {
        assert_eq!(safe_name("../../etc/passwd"), "etc-passwd");
        assert_eq!(safe_name("Mesa de café #2"), "mesa-de-caf-2");
        assert_eq!(safe_name("////"), "producto");
        assert!(safe_name(&"x".repeat(500)).len() <= 40);
        assert!(!safe_name("/Users/someone/Documents").contains('/'));
    }

    #[test]
    fn the_scene_has_one_piece_per_part_and_no_cad_when_the_manifest_is_missing() {
        let catalog = Catalog::builtin().unwrap();
        let scene = build_scene(&graph(), &catalog, Path::new("/nonexistent"), None, &|_| None, &|_| None);
        assert_eq!(scene.pieces.len(), 2);
        assert_eq!(scene.counts.stand_ins, 2);
        assert!(scene.files.is_empty());
    }

    #[test]
    fn rendering_is_refused_plainly_when_blender_is_missing() {
        let error = require_blender(None).unwrap_err().to_string();
        assert!(error.contains("Blender no está instalado"));
    }

    #[tokio::test]
    async fn assembles_the_parts_where_the_graph_puts_them() {
        if crate::find_cad_python().is_none() {
            return;
        }
        let catalog = Catalog::builtin().unwrap();
        let scene = build_scene(&graph(), &catalog, Path::new("/nonexistent"), None, &|_| None, &|_| None);
        let folder = std::env::temp_dir().join(format!("oswi-present-{}", std::process::id()));
        let out = folder.join("producto.glb");
        let summary = assemble(&scene, &out).await.unwrap();
        assert_eq!(summary.objects, 2);
        // a spans x -50..50, y 0..200. b is turned 90 degrees about its own origin (the middle of its base), so its
        // 200 mm height lies along x (300..500) and its body hangs 50 mm below the floor line.
        let [low, high] = summary.bbox_mm;
        let near = |a: [f64; 3], b: [f64; 3]| a.iter().zip(b).all(|(x, y)| (x - y).abs() < 0.5);
        assert!(near(low, [-50.0, -50.0, -50.0]) && near(high, [500.0, 200.0, 50.0]), "{low:?} {high:?}");
        assert!(std::fs::read(&out).unwrap().starts_with(b"glTF"));
        // The scratch folder is gone and the output folder holds nothing else.
        assert_eq!(std::fs::read_dir(&folder).unwrap().count(), 1);
        let _ = std::fs::remove_dir_all(folder);
    }

    #[tokio::test]
    async fn the_desk_is_assembled_from_its_real_cad_meshes() {
        if crate::find_cad_python().is_none() {
            return;
        }
        let (catalog, graph) = crate::tests::desk();
        let source = std::env::temp_dir().join(format!("oswi-present-cad-{}", std::process::id()));
        let manifest = crate::generate(&graph, &catalog, &source, &[]).await.unwrap();
        let manifest = crate::read_manifest(&source, &graph, &catalog).await.filter(|m| !m.outdated).unwrap_or(manifest);
        let scene = build_scene(&graph, &catalog, &source, Some(&manifest), &|_| None, &|_| None);
        assert_eq!(scene.counts.cad, 4, "{:?}", scene.counts);
        assert_eq!(scene.counts.cad_missing, 0);
        let out = source.join("render").join("mesa.glb");
        let summary = assemble(&scene, &out).await.unwrap();
        assert_eq!(summary.objects, 4);
        let [low, high] = summary.bbox_mm;
        // The desk top is 1400 x 700 mm and the whole desk stands on the floor.
        assert!(high[0] - low[0] >= 1399.0 && high[2] - low[2] >= 699.0, "{low:?} {high:?}");
        assert!(low[1] > -1.0 && high[1] > 600.0, "{low:?} {high:?}");
        if let Ok(folder) = std::env::var("OSWI_PRESENTATION_E2E") {
            // Full pipeline, only on request: it renders for real and takes minutes.
            let folder = PathBuf::from(folder);
            std::fs::create_dir_all(&folder).unwrap();
            let report = |p: f32, m: &str| eprintln!("{:>3.0}% {m}", p * 100.0);
            blender(&out, Make::Usdz { file: folder.join("mesa.usdz") }, &report).await.unwrap();
            blender(&out, Make::Hero { file: folder.join("mesa-hero.png"), samples: 48 }, &report).await.unwrap();
            let job = sheet_job("Escritorio de prueba", &graph, &catalog, Some(&manifest), Some(summary.bbox_mm), "2026-12-11");
            sheet(job, &folder.join("mesa-hero.png"), &folder.join("mesa-ficha.pdf")).await.unwrap();
            blender(&out, Make::Turntable { mp4: folder.join("mesa-turntable.mp4"), webp: folder.join("mesa-turntable.webp"), samples: 4 }, &report).await.unwrap();
            std::fs::copy(&out, folder.join("mesa.glb")).unwrap();
        }
        let _ = std::fs::remove_dir_all(source);
    }
}
