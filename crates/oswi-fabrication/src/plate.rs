//! Print plates: which printed parts share a bed, how much filament each plate takes, and the plate 3MF files.
use crate::cad::{FileEntry, Manifest, PartReport, run_python};
use crate::layout::{PLATE_GAP_MM, PlateItem, PlateSlot, pack_plates};
use crate::made_parts;
use anyhow::{Result, bail};
use oswi_catalog::{Catalog, Form};
use oswi_core::ProductGraph;
use serde::Serialize;
use serde_json::json;
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::path::Path;

const PLATE_KIND: &str = "plate_3mf";
const PLATE_WARNING: &str = "No se creó el 3MF de la plancha";

#[derive(Debug, Clone, Serialize)]
pub struct PlateSlotOut {
    #[serde(flatten)]
    pub slot: PlateSlot,
    pub name: String,
    /// Height of the part in its print orientation.
    pub height_mm: f32,
}

#[derive(Debug, Clone, Serialize)]
pub struct PlateOut {
    pub index: usize,
    pub slots: Vec<PlateSlotOut>,
    /// Share of the bed surface the footprints cover (bounding boxes, not true outlines).
    pub covered_percent: f32,
    /// Grams if every part were printed solid. Infill, walls and supports are not known, so this is an upper bound
    /// on the part, and it excludes supports and purge.
    pub grams: Option<f32>,
    pub grams_range: Option<[f32; 2]>,
    /// File name of the plate 3MF, only when the manifest lists it and it matches this exact arrangement.
    pub file: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct MaterialPlates {
    pub material: String,
    pub name: String,
    pub color: String,
    pub density_kg_m3: Option<f32>,
    pub density_range_kg_m3: Option<[f32; 2]>,
    pub density_source: Option<String>,
    pub plates: Vec<PlateOut>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Oversize {
    pub part: String,
    pub name: String,
    pub size_mm: [f32; 3],
}

#[derive(Debug, Clone, Serialize)]
pub struct PlatePlan {
    /// `ready`, `no_bed` (no printer in the workshop profile), `no_files` (no CAD meshes yet) or `outdated`.
    pub status: &'static str,
    pub bed_mm: Option<[f32; 3]>,
    pub gap_mm: f32,
    pub materials: Vec<MaterialPlates>,
    pub oversize: Vec<Oversize>,
}

impl PlatePlan {
    pub fn plate_count(&self) -> usize {
        self.materials.iter().map(|m| m.plates.len()).sum()
    }
}

struct Printed<'a> {
    id: String,
    name: String,
    material: &'a oswi_catalog::Material,
    report: &'a PartReport,
    size: [f32; 3],
}

fn printed<'a>(graph: &'a ProductGraph, catalog: &'a Catalog, reports: &'a [PartReport]) -> Vec<Printed<'a>> {
    made_parts(graph, catalog)
        .filter(|(_, m)| m.form == Form::Filament)
        .filter_map(|(p, m)| {
            let report = reports.iter().find(|r| r.id == p.id)?;
            let [x, y, z] = report.print_size_mm?;
            Some(Printed { id: p.id.clone(), name: p.name.clone(), material: m, report, size: [x as f32, y as f32, z as f32] })
        })
        .collect()
}

fn slug(text: &str) -> String {
    text.chars().map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' }).collect::<String>().split('-').filter(|s| !s.is_empty()).collect::<Vec<_>>().join("-")
}

/// The plate file name depends on the bed and on the exact arrangement, so a file made for another bed or
/// layout is never shown as current.
fn plate_file(material: &str, index: usize, bed: [f32; 3], slots: &[PlateSlot]) -> String {
    let mut hasher = DefaultHasher::new();
    let cells: Vec<[i32; 5]> = slots.iter().map(|s| [s.x.round() as i32, s.y.round() as i32, s.w.round() as i32, s.d.round() as i32, s.turned as i32]).collect();
    (bed.map(|v| v.round() as i32), &cells, slots.iter().map(|s| &s.part).collect::<Vec<_>>()).hash(&mut hasher);
    format!("plate-{}-{}-{:08x}.3mf", slug(material), index + 1, hasher.finish() as u32)
}

pub fn plate_plan(graph: &ProductGraph, catalog: &Catalog, manifest: Option<&Manifest>, bed: Option<[f32; 3]>) -> Option<PlatePlan> {
    if !made_parts(graph, catalog).any(|(_, m)| m.form == Form::Filament) {
        return None;
    }
    let empty = |status| PlatePlan { status, bed_mm: bed, gap_mm: PLATE_GAP_MM, materials: Vec::new(), oversize: Vec::new() };
    let Some(bed) = bed else { return Some(empty("no_bed")) };
    let Some(manifest) = manifest else { return Some(empty("no_files")) };
    if manifest.outdated {
        return Some(empty("outdated"));
    }
    let Some(cad) = manifest.cad.as_ref() else { return Some(empty("no_files")) };
    let parts = printed(graph, catalog, &cad.parts);
    if parts.is_empty() {
        return Some(empty("no_files"));
    }
    let mut plan = PlatePlan { status: "ready", ..empty("ready") };
    let mut materials: Vec<&str> = parts.iter().map(|p| p.material.id.as_str()).collect();
    materials.sort_unstable();
    materials.dedup();
    for id in materials {
        let group: Vec<&Printed> = parts.iter().filter(|p| p.material.id == id).collect();
        let material = group[0].material;
        let items: Vec<PlateItem> = group.iter().map(|p| PlateItem { part: p.id.clone(), w: p.size[0], d: p.size[1], h: p.size[2] }).collect();
        let pack = pack_plates(&items, bed);
        for part in &pack.oversize {
            if let Some(p) = group.iter().find(|p| &p.id == part) {
                plan.oversize.push(Oversize { part: p.id.clone(), name: p.name.clone(), size_mm: p.size });
            }
        }
        let density = material.density_kg_m3;
        let range = material.density_range_kg_m3;
        let plates = pack
            .plates
            .iter()
            .enumerate()
            .map(|(index, slots)| {
                let volume_cm3: f32 = slots.iter().filter_map(|s| group.iter().find(|p| p.id == s.part)).map(|p| p.report.volume_mm3 as f32 / 1000.0).sum();
                let covered: f32 = slots.iter().map(|s| s.w * s.d).sum::<f32>() / (bed[0] * bed[1]) * 100.0;
                let file = plate_file(&material.id, index, bed, slots);
                PlateOut {
                    index,
                    covered_percent: covered.round(),
                    // g/cm3 = kg/m3 / 1000
                    grams: density.map(|d| (volume_cm3 * d / 1000.0 * 10.0).round() / 10.0),
                    grams_range: density.is_none().then_some(range).flatten().map(|[lo, hi]| [(volume_cm3 * lo / 100.0).round() / 10.0, (volume_cm3 * hi / 100.0).round() / 10.0]),
                    file: manifest.files.iter().any(|f| f.kind == PLATE_KIND && f.path == file).then_some(file),
                    slots: slots
                        .iter()
                        .map(|s| {
                            let p = group.iter().find(|p| p.id == s.part);
                            PlateSlotOut { slot: s.clone(), name: p.map_or_else(|| s.part.clone(), |p| p.name.clone()), height_mm: p.map_or(0.0, |p| p.size[2]) }
                        })
                        .collect(),
                }
            })
            .collect();
        plan.materials.push(MaterialPlates {
            material: material.id.clone(),
            name: material.name.clone(),
            color: material.color.clone(),
            density_kg_m3: density,
            density_range_kg_m3: range,
            density_source: material.density_source.clone(),
            plates,
        });
    }
    Some(plan)
}

/// Builds the plate 3MF files for the current bed and lists them in the manifest on disk. A failure is recorded as
/// a warning on the first printed part's report so the Files view shows it; it never loses the other files.
pub async fn export_plates(graph: &ProductGraph, catalog: &Catalog, folder: &Path, bed: Option<[f32; 3]>) -> Result<Manifest> {
    let text = tokio::fs::read_to_string(folder.join("manifest.json")).await?;
    let mut manifest: Manifest = serde_json::from_str(&text)?;
    if let Ok(mut entries) = tokio::fs::read_dir(folder).await {
        while let Some(entry) = entries.next_entry().await? {
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.starts_with("plate-") && name.ends_with(".3mf") {
                let _ = tokio::fs::remove_file(entry.path()).await;
            }
        }
    }
    manifest.files.retain(|f| f.kind != PLATE_KIND);
    let outcome = match plate_plan(graph, catalog, Some(&manifest), bed) {
        Some(plan) if plan.status == "ready" => build(&plan, &manifest, folder).await,
        _ => Ok(Vec::new()),
    };
    if let Some(cad) = manifest.cad.as_mut() {
        for report in &mut cad.parts {
            report.warnings.retain(|w| !w.starts_with(PLATE_WARNING));
        }
        if let Err(error) = &outcome {
            if let Some(report) = cad.parts.iter_mut().find(|r| r.print_size_mm.is_some()) {
                report.warnings.push(format!("{PLATE_WARNING}: {error:#}"));
            }
        }
    }
    for path in outcome.unwrap_or_default() {
        manifest.files.push(FileEntry { path, kind: PLATE_KIND.into(), part: None });
    }
    tokio::fs::write(folder.join("manifest.json"), serde_json::to_vec_pretty(&manifest)?).await?;
    Ok(manifest)
}

async fn build(plan: &PlatePlan, manifest: &Manifest, folder: &Path) -> Result<Vec<String>> {
    let Some(bed) = plan.bed_mm else { bail!("no hay impresora en tu taller") };
    let mut plates = Vec::new();
    for material in &plan.materials {
        for plate in &material.plates {
            let slots: Vec<PlateSlot> = plate.slots.iter().map(|s| s.slot.clone()).collect();
            let mut listed = Vec::new();
            for s in &slots {
                let Some(stl) = manifest.files.iter().find(|f| f.kind == "stl" && f.part.as_deref() == Some(s.part.as_str())) else {
                    bail!("falta el STL de la pieza {}", s.part);
                };
                listed.push(json!({ "stl": stl.path, "part": s.part, "x": s.x, "y": s.y, "w": s.w, "d": s.d, "turned": s.turned }));
            }
            plates.push(json!({ "file": plate_file(&material.material, plate.index, bed, &slots), "slots": listed }));
        }
    }
    if plates.is_empty() {
        return Ok(Vec::new());
    }
    let folder = tokio::fs::canonicalize(folder).await?;
    let line = run_python("plate.py", json!({ "out_dir": folder, "plates": plates }), &folder).await?;
    #[derive(serde::Deserialize)]
    struct Made {
        files: Vec<String>,
    }
    Ok(serde_json::from_str::<Made>(&line)?.files)
}

impl Manifest {
    /// A file the manifest lists, by name. Only bare names inside the project folder are accepted.
    pub fn listed_file(&self, folder: &Path, path: &str) -> Result<std::path::PathBuf> {
        if !oswi_core::graph::is_safe_relative_path(path) || path.contains('/') || !self.files.iter().any(|f| f.path == path) {
            bail!("ese archivo no es parte de este proyecto");
        }
        let file = folder.join(path);
        if !file.is_file() {
            bail!("el archivo ya no está; genera los archivos de nuevo");
        }
        Ok(file)
    }
}
