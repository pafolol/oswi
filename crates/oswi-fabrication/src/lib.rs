mod assembly;
mod cad;
mod checks;
mod export;
mod fasteners;
mod presentation;
mod sculpt;
mod simulate;
pub mod kinematics;
pub mod collision;
mod layout;
mod plate;
mod steps;
mod workshop;

pub use cad::{PrintReport, SplitPlan, clearance_for, generate_with, job_parts_with, split_to_fit, CadReport, FileEntry, Manifest, Overlap, PartReport, PatternPiece, PatternReport, PatternSheet, seam_allowance, booklet, booklet_key, find_cad_python, fingerprint, generate, job_parts, picture, read_manifest};
pub use checks::check;
pub use export::csv_field;
pub use fasteners::Fastener;
pub use presentation::{Make, ModelFile, Report, SceneCounts, SceneJob, SceneSummary, TURNTABLE_FPS, TURNTABLE_SECONDS, assemble, badges, blender as blender_make, build_scene, safe_name, sheet, sheet_job};
pub use sculpt::{SCRIPT as MODEL_SCRIPT, find_blender, photograph, sculpt};
pub use assembly::Insertion;
pub use plate::{MaterialPlates, PlateOut, PlatePlan, export_plates, plate_plan};
pub use layout::{PLATE_GAP_MM, PlateItem, PlatePack, PlateSlot, pack_plates, CutItem, Piece, Placement, Stock, plan_stock};
pub use steps::{Mark, Measure, Step, steps};
pub use simulate::{Simulation, simulate};
pub use workshop::{DEFAULTS_NOTE, Missing, PrintSettings, PrinterProfile, TOOLS, Workshop, tool_search};

use oswi_catalog::{Family, Catalog, Form, Material};
use oswi_core::graph::Part;
use oswi_core::ProductGraph;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize)]
pub struct HardwareNeed {
    pub material: String,
    pub name: String,
    pub quantity: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct Plan {
    pub cuts: Vec<CutItem>,
    pub stock: Vec<Stock>,
    pub hardware: Vec<HardwareNeed>,
    pub supplies: Vec<HardwareNeed>,
    pub steps: Vec<Step>,
}

pub fn made_parts<'a>(graph: &'a ProductGraph, catalog: &'a Catalog) -> impl Iterator<Item = (&'a Part, &'a Material)> {
    graph.parts.iter().filter_map(move |p| Some((p, catalog.material(&p.solid.as_ref()?.material)?)))
}

pub fn uses_fabrication(graph: &ProductGraph) -> bool {
    graph.parts.iter().any(|p| p.solid.is_some())
}

pub fn plan(graph: &ProductGraph, catalog: &Catalog) -> Plan {
    let (cuts, stock) = plan_stock(graph, catalog);

    let mut hardware: BTreeMap<&str, u32> = BTreeMap::new();
    for joint in &graph.joints {
        if let Some(id) = &joint.hardware {
            *hardware.entry(id.as_str()).or_default() += joint.count;
        }
    }
    let grommets = made_parts(graph, catalog)
        .filter_map(|(p, _)| p.resolved.as_ref())
        .flat_map(|r| &r.holes)
        .filter(|h| {
            let purpose = h.purpose.to_lowercase();
            h.depth.is_none() && (55.0..=65.0).contains(&h.diameter) && (purpose.contains("grommet") || purpose.contains("pasacables"))
        })
        .count() as u32;
    if grommets > 0 {
        *hardware.entry("grommet-60").or_default() += grommets;
    }
    let uses = |family: Family| made_parts(graph, catalog).any(|(_, m)| m.family == family && matches!(m.form, Form::Sheet | Form::Board));
    let mut supplies: Vec<&str> = Vec::new();
    if uses(Family::Wood) {
        supplies.extend(["sandpaper", "finish-poly"]);
    }
    if uses(Family::Metal) {
        supplies.push("metal-file");
    }
    if uses(Family::Textile) {
        supplies.push("thread-heavy");
    }
    let is_wood = |id: &str| made_parts(graph, catalog).any(|(p, m)| p.id == id && m.family == Family::Wood);
    if graph.joints.iter().any(|j| j.glue && (is_wood(&j.a) || is_wood(&j.b))) {
        supplies.push("wood-glue");
    }
    let need = |id: &str, quantity: u32| {
        catalog.material(id).map(|m| HardwareNeed { material: m.id.clone(), name: m.name.clone(), quantity })
    };
    let hardware: Vec<HardwareNeed> = hardware.into_iter().filter_map(|(id, n)| need(id, n)).collect();
    if graph.joints.iter().any(|j| j.hardware.as_deref() == Some("dowel-8")) {
        supplies.push("dowel-centres-8");
    }
    let supplies: Vec<HardwareNeed> = supplies.into_iter().filter_map(|id| need(id, 1)).collect();
    let steps = steps(graph, catalog, &cuts, &hardware, &supplies);
    Plan { cuts, stock, hardware, supplies, steps }
}

#[cfg(test)]
mod tests;
