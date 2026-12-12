//! True mesh collision over the poses of a sweep, using the CAD meshes of every part (trimesh and
//! manifold3d in the CAD sandbox). The cheap axis-aligned check in `checks` stays as the pre-check.

use crate::cad::{ONE_AT_A_TIME, read_manifest, run_python};
use crate::kinematics::Sweep;
use anyhow::{Result, bail};
use oswi_catalog::Catalog;
use oswi_core::ProductGraph;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::path::Path;

/// Overlap volumes below this are tessellation noise and touching faces, not a collision.
pub const MIN_VOLUME_MM3: f64 = 2.0;
/// Clearance is only measured between parts closer than this.
pub const REACH_MM: f64 = 100.0;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Hit {
    pub a: String,
    pub b: String,
    pub a_name: String,
    pub b_name: String,
    /// Joint value of the first sampled pose where they overlap.
    pub value: f32,
    /// The last sampled value that was still clear: the contact happens between the two.
    pub previous_value: Option<f32>,
    pub volume_mm3: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Clearance {
    pub a_name: String,
    pub b_name: String,
    pub value: f32,
    pub mm: f64,
    /// Measured from sampled surface points: the true gap can be smaller by about this much.
    pub error_mm: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Collisions {
    pub steps: usize,
    pub pairs_checked: usize,
    pub first: Option<Hit>,
    pub hits: Vec<Hit>,
    pub clearance: Option<Clearance>,
    /// Pairs that already overlapped as drawn (a pin in its hole): they only count if the overlap grows.
    pub ignored: Vec<String>,
    /// Parts whose collision could not be checked, and why.
    pub unchecked: Vec<String>,
}

/// A part pair is worth checking when its relative placement changes somewhere in the sweep.
fn relative_changes(a: &[[f32; 16]], b: &[[f32; 16]]) -> bool {
    a.iter().zip(b).any(|(x, y)| x.iter().zip(y).any(|(p, q)| (p - q).abs() > 1e-4))
}

pub async fn collide(graph: &ProductGraph, catalog: &Catalog, out: &Path, sweep: &Sweep) -> Result<Collisions> {
    // The CAD files and the scratch folder are shared with `generate`: take our turn.
    let _turn = ONE_AT_A_TIME.acquire().await?;
    let Some(manifest) = read_manifest(out, graph, catalog).await else { bail!("Primero hay que crear los archivos CAD (pestaña Archivos).") };
    let Some(cad) = manifest.cad.as_ref().filter(|_| !manifest.outdated) else { bail!("Los archivos CAD están desactualizados: créalos otra vez antes de buscar colisiones.") };
    let out = tokio::fs::canonicalize(out).await?;
    let jobs = crate::cad::job_parts(graph, catalog);
    let mut parts = Vec::new();
    let mut unchecked = Vec::new();
    let moving: Vec<&String> = graph.links.iter().flat_map(|l| l.moved()).collect();
    for job in &jobs {
        let id = job["id"].as_str().unwrap_or_default();
        match cad.files.iter().find(|f| f.kind == "glb" && f.part.as_deref() == Some(id)) {
            Some(file) => parts.push(json!({ "id": id, "name": job["name"], "glb": out.join(&file.path), "position": job["position"], "rotation": job["rotation"] })),
            None if moving.iter().any(|m| *m == id) => unchecked.push(format!("{}: no tiene malla CAD", name(graph, id))),
            None => {}
        }
    }
    for part in graph.parts.iter().filter(|p| moving.contains(&&p.id) && !jobs.iter().any(|j| j["id"] == p.id.as_str())) {
        unchecked.push(format!("{}: no es una pieza fabricada, no se midió", part.name));
    }

    // Pose 0 is the drawn pose; the rest are the sweep.
    let matrices = |pose: &crate::kinematics::Pose| -> Value {
        Value::Object(pose.parts.iter().map(|p| (p.part.clone(), json!(p.matrix))).collect())
    };
    let mut poses = vec![json!({ "value": 0.0, "matrices": {} })];
    poses.extend(sweep.steps.iter().map(|s| json!({ "value": s.value, "matrices": matrices(&s.pose) })));
    let identity: [f32; 16] = std::array::from_fn(|n| if n % 5 == 0 { 1.0 } else { 0.0 });
    let track = |id: &str| -> Vec<[f32; 16]> {
        std::iter::once(identity)
            .chain(sweep.steps.iter().map(|s| s.pose.parts.iter().find(|p| p.part == id).map_or(identity, |p| p.matrix)))
            .collect()
    };
    let ids: Vec<&str> = parts.iter().filter_map(|p| p["id"].as_str()).collect();
    let tracks: Vec<Vec<[f32; 16]>> = ids.iter().map(|id| track(id)).collect();
    let mut pairs = Vec::new();
    for i in 0..ids.len() {
        for j in i + 1..ids.len() {
            if relative_changes(&tracks[i], &tracks[j]) {
                pairs.push(json!([ids[i], ids[j]]));
            }
        }
    }
    if pairs.is_empty() {
        return Ok(Collisions { steps: sweep.steps.len(), pairs_checked: 0, first: None, hits: vec![], clearance: None, ignored: vec![], unchecked });
    }
    let line = run_python("collide.py", json!({ "parts": parts, "poses": poses, "pairs": pairs, "min_volume_mm3": MIN_VOLUME_MM3, "reach_mm": REACH_MM }), &out).await?;
    let raw: Value = serde_json::from_str(&line)?;
    let hit = |h: &Value| Hit {
        a: h["a"].as_str().unwrap_or_default().into(),
        b: h["b"].as_str().unwrap_or_default().into(),
        a_name: name(graph, h["a"].as_str().unwrap_or_default()),
        b_name: name(graph, h["b"].as_str().unwrap_or_default()),
        value: h["value"].as_f64().unwrap_or_default() as f32,
        previous_value: h["previous_value"].as_f64().map(|v| v as f32),
        volume_mm3: h["max_volume_mm3"].as_f64().or(h["volume_mm3"].as_f64()).unwrap_or_default(),
    };
    let hits: Vec<Hit> = raw["hits"].as_array().map(|a| a.iter().map(hit).collect()).unwrap_or_default();
    let clearance = raw["clearance"].as_object().map(|c| Clearance {
        a_name: name(graph, c["a"].as_str().unwrap_or_default()),
        b_name: name(graph, c["b"].as_str().unwrap_or_default()),
        value: c["value"].as_f64().unwrap_or_default() as f32,
        mm: c["mm"].as_f64().unwrap_or_default(),
        error_mm: c["error_mm"].as_f64().unwrap_or_default(),
    });
    let ignored = raw["ignored"].as_array().map(|a| a.iter().map(|i| format!("{} y {} ya se solapaban en el dibujo ({:.0} mm³)", name(graph, i["a"].as_str().unwrap_or_default()), name(graph, i["b"].as_str().unwrap_or_default()), i["volume_mm3"].as_f64().unwrap_or_default())).collect()).unwrap_or_default();
    unchecked.extend(raw["unchecked"].as_array().into_iter().flatten().map(|u| format!("{}: {}", name(graph, u["part"].as_str().unwrap_or_default()), u["reason"].as_str().unwrap_or_default())));
    Ok(Collisions { steps: sweep.steps.len(), pairs_checked: raw["pairs_checked"].as_u64().unwrap_or(0) as usize, first: hits.first().cloned(), hits, clearance, ignored, unchecked })
}

fn name(graph: &ProductGraph, id: &str) -> String {
    graph.part(id).map_or_else(|| id.to_owned(), |p| p.name.clone())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::find_cad_python;
    use crate::kinematics::{sweep, tests::link};
    use crate::tests::solid;
    use oswi_core::Patch;
    use oswi_core::link::LinkKind;
    use std::collections::BTreeMap;

    fn add(graph: &mut ProductGraph, catalog: &Catalog, name: &str, size: [&str; 3], position: [&str; 3]) -> String {
        graph.apply(catalog, Patch::AddSolid { name: name.into(), solid: solid(size, position) }).unwrap();
        graph.parts.last().unwrap().id.clone()
    }

    async fn run(graph: &ProductGraph, catalog: &Catalog, tag: &str, link: &str, to: f32, steps: usize) -> Collisions {
        let out = std::env::temp_dir().join(format!("oswi-collide-{tag}-{}", std::process::id()));
        let manifest = crate::generate(graph, catalog, &out, &[]).await.unwrap();
        assert_eq!(manifest.cad_error, None);
        let swept = sweep(graph, link, 0.0, to, steps, &BTreeMap::new()).unwrap();
        let result = collide(graph, catalog, &out, &swept).await.unwrap();
        let _ = std::fs::remove_dir_all(out);
        result
    }

    #[tokio::test]
    async fn a_door_swinging_into_a_wall_is_caught_between_25_and_30_degrees() {
        if find_cad_python().is_none() {
            eprintln!("skipped: CAD engine not installed");
            return;
        }
        let catalog = Catalog::builtin().unwrap();
        let mut graph = ProductGraph::default();
        let door = add(&mut graph, &catalog, "Puerta", ["600", "1000", "20"], ["300", "0", "0"]);
        let wall = add(&mut graph, &catalog, "Muro", ["600", "1000", "20"], ["300", "0", "-300"]);
        let mut hinge = link(LinkKind::Revolute, &[door]);
        hinge.name = "Bisagra".into();
        hinge.max = 90.0;
        hinge.axis = [0.0, 1.0, 0.0];
        graph.apply(&catalog, Patch::SetLink { link: hinge }).unwrap();
        let id = graph.links[0].id.clone();
        let result = run(&graph, &catalog, "door", &id, 90.0, 18).await;
        let first = result.first.expect("the door must hit the wall");
        assert_eq!((first.a_name.as_str(), first.b_name.as_str()), ("Puerta", "Muro"));
        assert_eq!(first.value, 30.0, "{first:?}");
        assert_eq!(first.previous_value, Some(25.0));
        assert_eq!(result.hits.len(), 1);
        assert_eq!(result.clearance.as_ref().map(|c| c.mm), Some(0.0));

        // The same door against a wall far away never touches it and reports a real clearance.
        graph.apply(&catalog, Patch::MovePart { part_id: wall, position: [300.0, 0.0, -700.0], rotation: None }).unwrap();
        let clear = run(&graph, &catalog, "door2", &id, 90.0, 18).await;
        assert!(clear.first.is_none(), "{clear:?}");
        let gap = clear.clearance.expect("clearance within reach");
        // Fully open the door ends at z = -600 and the wall face is at -690: 90 mm, measured from sampled points.
        assert!((gap.mm - 90.0).abs() < 2.0 && gap.error_mm < 5.0 && gap.value == 90.0, "{gap:?}");
    }

    #[tokio::test]
    async fn a_crank_slider_locks_against_its_stop_between_50_and_60_degrees() {
        if find_cad_python().is_none() {
            eprintln!("skipped: CAD engine not installed");
            return;
        }
        let catalog = Catalog::builtin().unwrap();
        let mut graph = ProductGraph::default();
        let arm = add(&mut graph, &catalog, "Manivela", ["30", "10", "10"], ["15", "-5", "0"]);
        let rod = add(&mut graph, &catalog, "Biela", ["100", "10", "10"], ["80", "-5", "12"]);
        let slider = add(&mut graph, &catalog, "Corredera", ["20", "20", "10"], ["130", "-10", "24"]);
        let _stop = add(&mut graph, &catalog, "Tope", ["20", "20", "10"], ["95", "-10", "24"]);
        let mut crank = link(LinkKind::Crank, &[arm]);
        crank.name = "Manivela".into();
        crank.axis = [0.0, 0.0, 1.0];
        crank.crank_radius = 30.0;
        crank.rod_length = 100.0;
        crank.rod_parts = vec![rod];
        crank.slider_parts = vec![slider];
        graph.apply(&catalog, Patch::SetLink { link: crank }).unwrap();
        let id = graph.links[0].id.clone();
        let result = run(&graph, &catalog, "crank", &id, 360.0, 36).await;
        let first = result.first.clone().expect("the slider must hit the stop");
        assert_eq!((first.a_name.as_str(), first.b_name.as_str()), ("Corredera", "Tope"), "{result:?}");
        assert_eq!((first.value, first.previous_value), (60.0, Some(50.0)), "{first:?}");
    }
}
