use crate::*;
use oswi_catalog::Catalog;
use oswi_core::fabrication::{Axis, Expr, Hole, Solid, SolidShape};
use oswi_core::{Patch, ProductGraph, Severity};

pub(crate) fn solid(size: [&str; 3], position: [&str; 3]) -> Solid {
    Solid {
        shape: SolidShape::Box,
        material: "plywood-birch-18".into(),
        size: size.map(Expr::from),
        position: position.map(Expr::from),
        rotation: [0.0; 3],
        holes: Vec::new(),
        fillet: None,
        profile: Vec::new(),
        wall: None,
    }
}

pub(crate) fn desk() -> (Catalog, ProductGraph) {
    let catalog = Catalog::builtin().unwrap();
    let mut graph = ProductGraph::default();
    let apply = |graph: &mut ProductGraph, patch| graph.apply(&catalog, patch).unwrap();
    for (name, value, min, max) in [("width", 1400.0, 800.0, 2000.0), ("depth", 700.0, 400.0, 900.0), ("height", 750.0, 600.0, 900.0), ("t", 18.0, 12.0, 25.0)] {
        apply(&mut graph, Patch::SetParameter { name: name.into(), label: None, value, min: Some(min), max: Some(max) });
    }
    let mut top = solid(["width", "t", "depth"], ["0", "height - t", "0"]);
    top.holes.push(Hole {
        axis: Axis::Y,
        position: ["width/2 - 150".into(), "0".into(), "-depth/2 + 100".into()],
        diameter: "60".into(),
        depth: None,
        purpose: "cables".into(),
    });
    apply(&mut graph, Patch::AddSolid { name: "Desktop".into(), solid: top });
    for (name, x) in [("Left side", "-width/2 + 50"), ("Right side", "width/2 - 50")] {
        apply(&mut graph, Patch::AddSolid { name: name.into(), solid: solid(["t", "height - t", "depth - 80"], [x, "0", "0"]) });
    }
    apply(&mut graph, Patch::AddSolid { name: "Back brace".into(), solid: solid(["width - 100 - t", "200", "t"], ["0", "height - t - 200", "-200"]) });
    let ids: Vec<String> = graph.parts.iter().map(|p| p.id.clone()).collect();
    for (a, b) in [(0, 1), (0, 2), (1, 3), (2, 3)] {
        apply(&mut graph, Patch::AddJoint { a: ids[a].clone(), b: ids[b].clone(), hardware: Some("confirmat-50".into()), count: 3, glue: true });
    }
    (catalog, graph)
}

#[test]
fn a_desk_has_no_design_errors() {
    let (catalog, graph) = desk();
    let findings = check(&graph, &catalog);
    let errors: Vec<_> = findings.iter().filter(|f| f.severity == Severity::Error).collect();
    assert!(errors.is_empty(), "{errors:?}");
    assert!(findings.iter().any(|f| f.rule == "strength_not_calculated"));
}

#[test]
fn widening_the_desk_updates_every_derived_result() {
    let (catalog, mut graph) = desk();
    let before = plan(&graph, &catalog);
    let events = graph
        .apply(&catalog, Patch::SetParameter { name: "width".into(), label: None, value: 1600.0, min: None, max: None })
        .unwrap();
    assert_eq!(events.len(), 5, "the parameter, the top, both sides and the brace");
    let after = plan(&graph, &catalog);

    let length = |p: &Plan, name: &str| p.cuts.iter().find(|c| c.name == name).unwrap().length_mm;
    assert_eq!(length(&before, "Desktop"), 1400.0);
    assert_eq!(length(&after, "Desktop"), 1600.0);
    assert_eq!(length(&after, "Back brace"), length(&before, "Back brace") + 200.0);
    let text = |p: &Plan| serde_json::to_string(&p.steps).unwrap();
    assert!(text(&before).contains("1400 × 700") && text(&after).contains("1600 × 700"));
    assert!(!text(&after).contains("1400 × 700"));
}

#[test]
fn steps_cut_before_drilling_and_drill_before_assembly() {
    let (catalog, graph) = desk();
    let phases: Vec<&str> = plan(&graph, &catalog).steps.iter().map(|s| s.phase).collect();
    let last = |p: &str| phases.iter().rposition(|x| *x == p).unwrap();
    let first = |p: &str| phases.iter().position(|x| *x == p).unwrap();
    assert!(last("cut") < first("drill"));
    assert!(last("drill") < first("assemble"));
    assert!(phases.iter().any(|p| *p == "assemble"));
}

#[test]
fn counts_identical_pieces_and_fits_them_on_sheets() {
    let (catalog, graph) = desk();
    let plan = plan(&graph, &catalog);
    assert_eq!(plan.cuts.iter().find(|c| c.name == "Side").unwrap().quantity, 2);
    assert_eq!(plan.hardware[0].quantity, 12);
    let sheet = &plan.stock[0];
    assert!(sheet.too_big.is_empty());
    for piece in &sheet.pieces {
        for p in &piece.placements {
            assert!(p.x + p.length <= sheet.length_mm && p.y + p.width <= sheet.width_mm);
        }
        for (i, a) in piece.placements.iter().enumerate() {
            for b in &piece.placements[i + 1..] {
                assert!(a.x + a.length <= b.x || b.x + b.length <= a.x || a.y + a.width <= b.y || b.y + b.width <= a.y);
            }
        }
    }
}

#[test]
fn fits_a_wide_desk_on_one_sheet() {
    let catalog = Catalog::builtin().unwrap();
    let mut graph = ProductGraph::default();
    let pieces = [(1600, 632), (1464, 300), (1000, 220), (1464, 120), (1464, 40), (220, 110), (220, 110), (220, 110)];
    for (i, (l, w)) in pieces.iter().enumerate() {
        let size = [l.to_string(), "18".into(), w.to_string()];
        let part = solid([&size[0], &size[1], &size[2]], ["0", &(i * 100).to_string(), "0"]);
        graph.apply(&catalog, Patch::AddSolid { name: format!("Piece {i}"), solid: part }).unwrap();
    }
    let sheet = &plan(&graph, &catalog).stock[0];
    assert_eq!(sheet.pieces.len(), 1);
    assert_eq!(sheet.pieces[0].placements.len(), 8);
}

#[test]
fn a_pin_in_its_hole_is_not_an_overlap() {
    let catalog = Catalog::builtin().unwrap();
    let mut graph = ProductGraph::default();
    let mut rail = solid(["100", "18", "40"], ["0", "0", "0"]);
    rail.holes.push(Hole { axis: Axis::Y, position: ["0".into(), "0".into(), "0".into()], diameter: "8.4".into(), depth: None, purpose: String::new() });
    let mut pin = solid(["8", "40", "8"], ["0", "0", "0"]);
    pin.shape = SolidShape::Cylinder;
    pin.material = "filament-pla".into();
    graph.apply(&catalog, Patch::AddSolid { name: "Rail".into(), solid: rail }).unwrap();
    graph.apply(&catalog, Patch::AddSolid { name: "Pin".into(), solid: pin }).unwrap();
    assert!(!check(&graph, &catalog).iter().any(|f| f.rule == "parts_overlap"));
}

#[test]
fn an_off_centre_profile_is_centred() {
    let catalog = Catalog::builtin().unwrap();
    let mut graph = ProductGraph::default();
    let mut wedge = solid(["0", "0", "70"], ["0", "0", "0"]);
    wedge.shape = SolidShape::Extrusion;
    wedge.material = "filament-pla".into();
    wedge.profile = [["0", "5"], ["90", "5"], ["30", "85"]].map(|p| p.map(Expr::from)).to_vec();
    graph.apply(&catalog, Patch::AddSolid { name: "Wedge".into(), solid: wedge }).unwrap();
    let resolved = graph.parts[0].resolved.as_ref().unwrap();
    assert_eq!(resolved.size, [90.0, 80.0, 70.0]);
    assert_eq!(resolved.profile, vec![[-45.0, 0.0], [45.0, 0.0], [-15.0, 80.0]]);
}

#[test]
fn reports_parts_that_overlap_or_do_not_fit() {
    let (catalog, mut graph) = desk();
    graph.apply(&catalog, Patch::AddSolid { name: "Slab".into(), solid: solid(["2600", "18", "300"], ["0", "300", "0"]) }).unwrap();
    let rules: Vec<String> = check(&graph, &catalog).into_iter().map(|f| f.rule).collect();
    assert!(rules.contains(&"bigger_than_stock".to_string()));
    assert!(rules.contains(&"parts_overlap".to_string()));
    assert!(rules.contains(&"not_joined".to_string()));
}

#[test]
fn a_parameter_that_breaks_a_part_changes_nothing() {
    let (catalog, mut graph) = desk();
    let before = serde_json::to_string(&graph).unwrap();
    let patch = Patch::SetParameter { name: "depth".into(), label: None, value: 60.0, min: Some(0.0), max: None };
    assert!(graph.apply(&catalog, patch).is_err());
    assert_eq!(serde_json::to_string(&graph).unwrap(), before);
}

#[test]
fn graphs_saved_before_fabrication_still_load() {
    let old = r##"{"requirements":[],"assumptions":[],"parts":[{"id":"M1","name":"Plate","catalog_id":null,
        "custom":{"shape":"box","size":[100,3,80],"color":"#333333"},"position":[0,0,0],"rotation":[0,0,0]}],
        "wires":[],"firmware":[],"counter":1}"##;
    let graph: ProductGraph = serde_json::from_str(old).unwrap();
    assert!(graph.parameters.is_empty() && graph.joints.is_empty());
    assert!(!uses_fabrication(&graph));
    assert!(check(&graph, &Catalog::builtin().unwrap()).is_empty());
}

#[tokio::test]
async fn generates_real_cad_files() {
    if find_cad_python().is_none() {
        eprintln!("skipped: CAD engine not installed");
        return;
    }
    let (catalog, graph) = desk();
    let out = std::env::temp_dir().join(format!("oswi-cad-test-{}", std::process::id()));
    let manifest = generate(&graph, &catalog, &out, &[]).await.unwrap();
    assert_eq!(manifest.cad_error, None);
    let cad = manifest.cad.unwrap();
    assert_eq!(cad.step_solids, 4);
    assert!(cad.parts.iter().all(|p| p.valid), "{:?}", cad.parts);
    assert!(cad.overlaps.is_empty(), "{:?}", cad.overlaps);
    let top = &cad.parts[0];
    let expected = 1400.0 * 18.0 * 700.0 - std::f64::consts::PI * 30.0 * 30.0 * 18.0;
    assert!((top.volume_mm3 - expected).abs() < 5.0, "{} vs {expected}", top.volume_mm3);
    for file in ["assembly.step", "cut-list.csv", "cut-layout.svg", "build-guide.md"] {
        assert!(std::fs::metadata(out.join(file)).unwrap().len() > 100, "{file}");
    }

    let started = std::time::Instant::now();
    let again = generate(&graph, &catalog, &out, &[]).await.unwrap();
    eprintln!("unchanged design regenerated in {:?}", started.elapsed());
    assert_eq!(again.cad.unwrap().step_solids, 4, "an unchanged design reuses its CAD report");
    assert!(std::fs::metadata(out.join("assembly.step")).unwrap().len() > 100, "and keeps its CAD files");
    std::fs::remove_file(out.join("assembly.step")).unwrap();
    generate(&graph, &catalog, &out, &[]).await.unwrap();
    assert!(out.join("assembly.step").is_file(), "a missing CAD file is built again");
    let _ = std::fs::remove_dir_all(out);
}

fn hardware_of(plan: &Plan) -> Vec<Fastener> {
    plan.steps.iter().filter(|s| s.phase == "assemble").flat_map(|s| s.fasteners.clone()).collect()
}

#[test]
fn every_screw_stays_inside_the_two_parts_it_joins() {
    let (catalog, graph) = desk();
    let hardware = hardware_of(&plan(&graph, &catalog));
    assert_eq!(hardware.len(), 12);
    for f in &hardware {
        let end = f.end();
        let (low, high) = checks::bounds(graph.part(&f.into).unwrap()).unwrap();
        assert!((0..3).all(|k| end[k] > low[k] - 0.1 && end[k] < high[k] + 0.1), "{f:?} comes out the far side");
        let (low, high) = checks::bounds(graph.part(&f.through).unwrap()).unwrap();
        assert!((0..3).all(|k| f.start[k] > low[k] - 0.1 && f.start[k] < high[k] + 0.1), "{f:?} starts outside");
    }
}

#[test]
fn widening_the_desk_moves_the_screws_and_their_measurements() {
    let (catalog, mut graph) = desk();
    let before = hardware_of(&plan(&graph, &catalog));
    graph.apply(&catalog, Patch::SetParameter { name: "width".into(), label: None, value: 1600.0, min: None, max: None }).unwrap();
    let after = hardware_of(&plan(&graph, &catalog));
    let furthest = |list: &[Fastener]| list.iter().map(|f| f.start[0]).fold(0.0f32, f32::max);
    assert!((furthest(&after) - furthest(&before) - 100.0).abs() < 1.0);
}

#[test]
fn dowel_steps_say_where_to_drill_both_parts() {
    let (catalog, mut graph) = desk();
    for joint in &mut graph.joints {
        joint.hardware = Some("dowel-8".into());
    }
    let plan = plan(&graph, &catalog);
    let drilling: String = plan.steps.iter().filter(|s| s.phase == "drill").flat_map(|s| s.details.clone()).collect::<Vec<_>>().join("\n");
    assert!(drilling.contains("agujeros para tarugos de 8 mm"), "{drilling}");
    assert!(drilling.contains("mm del borde"));
    assert!(plan.steps.iter().any(|s| s.title == "Haz los agujeros de Left side"));
    assert!(plan.steps.iter().any(|s| s.title == "Haz los agujeros de Desktop"));
}

fn real_desk() -> (Catalog, ProductGraph) {
    (Catalog::builtin().unwrap(), serde_json::from_str(include_str!("../testdata/dowelled-desk.json")).unwrap())
}

#[test]
fn the_assembly_order_can_really_be_followed() {
    let (catalog, graph) = real_desk();
    let hardware = fasteners::layout(&graph, &catalog).fasteners;
    let joins = assembly::plan(&graph, &hardware);
    let mut group: std::collections::HashMap<&str, usize> = graph.parts.iter().enumerate().map(|(i, p)| (p.id.as_str(), i)).collect();
    let mut used = Vec::new();
    for join in &joins {
        let of = |ids: &[String], group: &std::collections::HashMap<&str, usize>| ids.iter().map(|id| group[id.as_str()]).collect::<std::collections::BTreeSet<_>>();
        let (moving, fixed) = (of(&join.moving, &group), of(&join.fixed, &group));
        assert_eq!((moving.len(), fixed.len()), (1, 1), "a piece is used before it was built: {join:?}");
        assert_ne!(moving, fixed, "these are already joined: {join:?}");
        let into = *fixed.first().unwrap();
        let moved = *moving.first().unwrap();
        for g in group.values_mut() {
            if *g == moved {
                *g = into;
            }
        }
        let mut directions = Vec::new();
        for joint in &join.joints {
            used.push(joint.id.clone());
            let mine = if join.moving.contains(&joint.a) { &joint.a } else { &joint.b };
            let Some(f) = hardware.iter().find(|f| f.joint == joint.id && f.kind == oswi_catalog::FastenerKind::Dowel) else { continue };
            let sign = if &f.into == mine { 1.0 } else { -1.0 };
            directions.push(f.direction.map(|d| d * sign + 0.0));
        }
        assert!(directions.windows(2).all(|d| d[0] == d[1]), "dowels point different ways: {join:?}");
        assert!(!join.awkward, "no way to do this one: {join:?}");
    }
    used.sort();
    let mut all: Vec<String> = graph.joints.iter().map(|j| j.id.clone()).collect();
    all.sort();
    assert_eq!(used, all);
}

#[test]
fn a_screw_too_long_for_the_wood_is_an_error() {
    let catalog = Catalog::builtin().unwrap();
    let mut graph = ProductGraph::default();
    for (name, y) in [("Lower", "0"), ("Upper", "18")] {
        graph.apply(&catalog, Patch::AddSolid { name: name.into(), solid: solid(["200", "18", "100"], ["0", y, "0"]) }).unwrap();
    }
    let ids: Vec<String> = graph.parts.iter().map(|p| p.id.clone()).collect();
    graph.apply(&catalog, Patch::AddJoint { a: ids[0].clone(), b: ids[1].clone(), hardware: Some("screw-wood-50".into()), count: 2, glue: false }).unwrap();
    assert!(check(&graph, &catalog).iter().any(|f| f.rule == "screw_pokes_through" && f.severity == Severity::Error));
}

#[test]
fn a_component_must_sit_inside_its_case() {
    let catalog = Catalog::builtin().unwrap();
    let mut graph = ProductGraph::default();
    let mut case = solid(["90", "35", "60"], ["0", "0", "0"]);
    case.shape = SolidShape::Shell;
    case.material = "filament-petg".into();
    graph.apply(&catalog, Patch::AddSolid { name: "Case".into(), solid: case }).unwrap();
    graph.apply(&catalog, Patch::AddComponent { catalog_id: "esp32-devkitc".into(), name: None, position: None }).unwrap();
    let board = graph.parts[1].id.clone();
    let mut at = |y: f32, x: f32| {
        graph.apply(&catalog, Patch::MovePart { part_id: board.clone(), position: [x, y, 0.0], rotation: Some([0.0; 3]) }).unwrap();
        check(&graph, &catalog).iter().any(|f| f.rule == "component_in_wall")
    };
    assert!(!at(2.4, 0.0));
    assert!(at(2.4, 30.0));
}

#[test]
fn every_measurement_leads_from_a_real_edge_to_its_hole() {
    let (catalog, graph) = real_desk();
    let steps = plan(&graph, &catalog).steps;
    let marks: Vec<&Mark> = steps.iter().flat_map(|s| &s.marks).collect();
    assert!(marks.len() > 30);
    for mark in marks {
        let (low, high) = checks::bounds(graph.part(&mark.part).unwrap()).unwrap();
        assert_eq!(mark.measures.len(), 2);
        for m in &mark.measures {
            let apart: f32 = (0..3).map(|k| (mark.at[k] - m.from[k]).powi(2)).sum::<f32>().sqrt();
            assert!((apart - m.mm).abs() < 0.11, "{mark:?}");
            assert!((0..3).any(|k| (m.from[k] - low[k]).abs() < 0.01 || (m.from[k] - high[k]).abs() < 0.01), "not on an edge: {mark:?}");
        }
    }
}

#[test]
fn the_workshop_flags_what_the_user_cannot_do() {
    let catalog = Catalog::builtin().unwrap();
    let graph: ProductGraph = serde_json::from_str(include_str!("../testdata/dowelled-desk.json")).unwrap();
    let plan = plan(&graph, &catalog);
    let basic = Workshop { configured: true, tools: vec!["drill".into(), "saw".into()], ..Workshop::default() };
    assert!(basic.check(&graph, &catalog).iter().any(|f| f.rule == "dowels_without_clamps"));
    let missing: Vec<String> = basic.missing(&plan.steps).into_iter().map(|m| m.name).collect();
    assert!(missing.contains(&"Broca avellanadora".to_string()) && missing.contains(&"Sierra de copa".to_string()), "{missing:?}");
    assert!(!missing.contains(&"Taladro".to_string()) && !missing.contains(&"Sierra".to_string()), "{missing:?}");
    assert!(basic.describe().unwrap().contains("Usa tornillos, no tarugos"));
    assert!(Workshop::default().check(&graph, &catalog).is_empty() && Workshop::default().missing(&plan.steps).is_empty());
}

#[test]
fn a_part_bigger_than_the_printer_is_an_error() {
    let catalog = Catalog::builtin().unwrap();
    let mut graph: ProductGraph = serde_json::from_str(include_str!("../testdata/dowelled-desk.json")).unwrap();
    graph.parts.truncate(1);
    graph.joints.clear();
    let part = &mut graph.parts[0];
    part.solid.as_mut().unwrap().material = "filament-pla".into();
    part.resolved.as_mut().unwrap().size = [230.0, 20.0, 100.0];
    let printer = |bed| Workshop { configured: true, printer_bed_mm: Some(bed), ..Workshop::default() };
    assert!(printer([220.0, 220.0, 250.0]).check(&graph, &catalog).iter().any(|f| f.rule == "printer_too_small"));
    assert!(printer([250.0, 220.0, 250.0]).check(&graph, &catalog).is_empty());
}

#[test]
fn a_bolted_metal_frame_is_not_described_as_woodwork() {
    let catalog = Catalog::builtin().unwrap();
    let mut graph = ProductGraph::default();
    let tube = |size, position| Solid { material: "steel-tube-25".into(), ..solid(size, position) };
    graph.apply(&catalog, Patch::AddSolid { name: "Post".into(), solid: tube(["25", "500", "25"], ["0", "0", "0"]) }).unwrap();
    graph.apply(&catalog, Patch::AddSolid { name: "Rail".into(), solid: tube(["500", "25", "25"], ["237.5", "475", "25"]) }).unwrap();
    let ids: Vec<String> = graph.parts.iter().map(|p| p.id.clone()).collect();
    graph.apply(&catalog, Patch::AddJoint { a: ids[0].clone(), b: ids[1].clone(), hardware: Some("bolt-m6-70".into()), count: 1, glue: false }).unwrap();

    let findings = check(&graph, &catalog);
    assert!(findings.iter().all(|f| f.severity != Severity::Error), "{findings:?}");
    let plan = plan(&graph, &catalog);
    let text = serde_json::to_string(&plan.steps).unwrap().to_lowercase();
    for expected in ["sierra para metal", "llave de tuercas", "perno 1:", "6.6 mm"] {
        assert!(text.contains(expected), "missing {expected}: {text}");
    }
    for wrong in ["madera", "lija", "agujeros guía", "tornillo"] {
        assert!(!text.contains(wrong), "mentions {wrong}: {text}");
    }
    assert!(plan.supplies.iter().all(|s| s.material != "sandpaper" && s.material != "wood-glue"));
}

#[test]
fn a_fabric_bag_is_cut_hemmed_and_sewn() {
    let catalog = Catalog::builtin().unwrap();
    let mut graph = ProductGraph::default();
    let cloth = |size, position| Solid { material: "canvas-cotton".into(), ..solid(size, position) };
    graph.apply(&catalog, Patch::AddSolid { name: "Front".into(), solid: cloth(["350", "400", "1"], ["0", "0", "0"]) }).unwrap();
    graph.apply(&catalog, Patch::AddSolid { name: "Back".into(), solid: cloth(["350", "400", "1"], ["0", "0", "1"]) }).unwrap();
    let ids: Vec<String> = graph.parts.iter().map(|p| p.id.clone()).collect();
    graph.apply(&catalog, Patch::AddJoint { a: ids[0].clone(), b: ids[1].clone(), hardware: None, count: 1, glue: false }).unwrap();

    let plan = plan(&graph, &catalog);
    let text = serde_json::to_string(&plan.steps).unwrap().to_lowercase();
    for expected in ["tijeras para tela", "dobladillo de front", "cose las dos piezas"] {
        assert!(text.contains(expected), "missing {expected}: {text}");
    }
    for wrong in ["madera", "taladr", "sierra\"", "tornillo"] {
        assert!(!text.contains(wrong), "mentions {wrong}: {text}");
    }
    assert!(plan.supplies.iter().any(|s| s.material == "thread-heavy"));
}

#[test]
fn a_spanish_grommet_hole_adds_the_grommet() {
    let (catalog, mut graph) = desk();
    let grommets = |graph: &ProductGraph| plan(graph, &catalog).hardware.iter().find(|h| h.material == "grommet-60").map(|h| h.quantity);
    graph.parts[0].resolved.as_mut().unwrap().holes[0].purpose = "Agujero para PASACABLES".into();
    assert_eq!(grommets(&graph), Some(1));
    graph.parts[0].resolved.as_mut().unwrap().holes[0].purpose = "Cable grommet".into();
    assert_eq!(grommets(&graph), Some(1));
    graph.parts[0].resolved.as_mut().unwrap().holes[0].purpose = "cables".into();
    assert_eq!(grommets(&graph), None);
}

#[test]
fn guide_sentences_read_in_spanish_with_the_material_names() {
    let (catalog, graph) = real_desk();
    let plan = plan(&graph, &catalog);
    let text: String = plan.steps.iter().flat_map(|s| s.details.iter().map(String::as_str)).collect::<Vec<_>>().join("\n");
    assert!(text.contains("de tabla de pino, 19 × 89 mm"), "{text}");
    assert!(text.contains("de triplay de pino lijado, 18 mm"), "{text}");
    assert!(text.contains("tornillos para madera, 50 mm"), "{text}");
    assert!(plan.hardware.iter().any(|h| h.name == "Tarugos de madera, 8 mm"));
    assert!(plan.supplies.iter().any(|s| s.name == "Marcadores de centro para tarugos, 8 mm"));
}

#[test]
fn a_material_that_starts_with_an_acronym_keeps_its_capitals_mid_sentence() {
    let catalog = Catalog::builtin().unwrap();
    let mut graph: ProductGraph = serde_json::from_str(include_str!("../testdata/dowelled-desk.json")).unwrap();
    for part in &mut graph.parts {
        if let Some(solid) = part.solid.as_mut().filter(|s| s.material == "plywood-pine-18") {
            solid.material = "mdf-18".into();
        }
    }
    let plan = plan(&graph, &catalog);
    assert!(plan.steps.iter().flat_map(|s| &s.details).any(|d| d.contains("de MDF, 18 mm")));
}

#[test]
fn built_groups_are_listed_without_a_double_and() {
    let (catalog, graph) = real_desk();
    let details: Vec<String> = plan(&graph, &catalog).steps.iter().filter(|s| s.phase == "assemble").flat_map(|s| s.details.clone()).collect();
    assert!(
        details.contains(&"Usa lo que ya armaste: Front right leg, Back right leg y Right side rail; sección de Rear stretcher panel (5 piezas).".to_string()),
        "{details:?}"
    );
    assert!(details.iter().filter(|d| d.starts_with("Usa lo que ya armaste")).all(|d| d.matches(" y ").count() <= 2), "{details:?}");
}

#[test]
fn hardware_wording_does_not_assume_a_gender() {
    let (catalog, mut graph) = real_desk();
    graph.joints[0].hardware = Some("bracket-corner".into());
    graph.joints[0].count = 2;
    let all: Vec<String> = plan(&graph, &catalog).steps.iter().flat_map(|s| s.details.clone()).collect();
    let line = all.iter().find(|d| d.starts_with("Únelas con")).unwrap_or_else(|| panic!("{all:?}"));
    assert!(line.starts_with("Únelas con 2 × ") && line.ends_with(" donde se juntan las dos piezas."), "{line}");
    assert!(!line.contains("colocad"), "{line}");
}

#[test]
fn a_group_that_is_not_fixed_to_the_rest_is_pointed_out() {
    let (catalog, mut graph) = desk();
    assert!(!check(&graph, &catalog).iter().any(|f| f.rule == "loose_group"));
    for (name, y) in [("Drawer bottom", "100"), ("Drawer top", "118")] {
        graph.apply(&catalog, Patch::AddSolid { name: name.into(), solid: solid(["300", "18", "300"], ["0", y, "0"]) }).unwrap();
    }
    let ids: Vec<String> = graph.parts.iter().rev().take(2).map(|p| p.id.clone()).collect();
    graph.apply(&catalog, Patch::AddJoint { a: ids[0].clone(), b: ids[1].clone(), hardware: None, count: 1, glue: true }).unwrap();
    assert!(check(&graph, &catalog).iter().any(|f| f.rule == "loose_group" && f.parts.len() == 2));
}
