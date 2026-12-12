use crate::*;
use oswi_catalog::Catalog;
use oswi_core::fabrication::{Axis, Expr, Hole, HoleStyle, Pattern, Section, SectionKind, Solid, SolidShape};
use oswi_core::{Patch, ProductGraph, Severity};

pub(crate) fn plain_hole() -> Hole {
    Hole {
        axis: Axis::Y,
        position: ["0".into(), "0".into(), "0".into()],
        diameter: "1".into(),
        depth: None,
        purpose: String::new(),
        style: Default::default(),
        head_diameter: None,
        head_depth: None,
        angle: None,
        flip: false,
        pattern: None,
    }
}

pub(crate) fn solid(size: [&str; 3], position: [&str; 3]) -> Solid {
    Solid {
        shape: SolidShape::Box,
        material: "plywood-birch-18".into(),
        color: None,
        size: size.map(Expr::from),
        position: position.map(Expr::from),
        rotation: [0.0; 3],
        holes: Vec::new(),
        fillet: None,
        chamfer: None,
        edges: Default::default(),
        profile: Vec::new(),
        wall: None,
        path: Vec::new(),
        smooth: false,
        section: None,
        sections: Vec::new(),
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
        ..plain_hole()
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
    rail.holes.push(Hole { diameter: "8.4".into(), ..plain_hole() });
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
    let ids: Vec<String> = basic.missing(&plan.steps).into_iter().map(|m| m.id).collect();
    assert!(ids.contains(&"countersink".to_string()) && ids.contains(&"hole_saw".to_string()), "{ids:?}");
    assert!(basic.describe().unwrap().contains("Usa tornillos, no tarugos"));
    assert!(Workshop::default().check(&graph, &catalog).is_empty() && Workshop::default().missing(&plan.steps).is_empty());
}

#[test]
fn only_known_tools_have_a_store_search() {
    assert_eq!(tool_search("drill"), Some("cordless drill driver"));
    assert!(TOOLS.iter().all(|(id, _, _)| tool_search(id).is_some()));
    assert_eq!(tool_search("printer"), Some("3d printer"));
    assert_eq!(tool_search("store_cuts"), None);
    assert_eq!(tool_search("../etc"), None);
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

// ---- Parametric features and real exports on products that are not desks ----

fn expr_list<const N: usize>(items: [&str; N]) -> [Expr; N] {
    items.map(Expr::from)
}

fn product(catalog: &Catalog, parts: Vec<(&str, Solid)>) -> ProductGraph {
    let mut graph = ProductGraph::default();
    for (name, solid) in parts {
        graph.apply(catalog, Patch::AddSolid { name: name.into(), solid }).unwrap();
    }
    graph
}

fn bobbin() -> Solid {
    let mut s = solid(["1", "1", "1"], ["0", "0", "0"]);
    s.shape = SolidShape::Revolve;
    s.material = "filament-pla".into();
    s.profile = [(0, 0), (20, 0), (20, 3), (8, 3), (8, 37), (20, 37), (20, 40), (0, 40)]
        .map(|(r, h)| [Expr::from(r.to_string().as_str()), Expr::from(h.to_string().as_str())])
        .to_vec();
    s.holes.push(Hole {
        position: expr_list(["14", "0", "0"]),
        diameter: "3".into(),
        pattern: Some(Pattern::Polar { count: "6".into(), center: expr_list(["0", "0", "0"]), sweep: None }),
        ..plain_hole()
    });
    s
}

fn countersunk_bracket() -> Solid {
    let mut s = solid(["60", "2", "40"], ["0", "0", "0"]);
    s.material = "aluminium-sheet-2".into();
    s.holes.push(Hole {
        position: expr_list(["-15", "0", "0"]),
        diameter: "3.4".into(),
        style: HoleStyle::Countersink,
        head_diameter: Some("6.5".into()),
        pattern: Some(Pattern::Linear { count: "3".into(), step: expr_list(["15", "0", "0"]) }),
        ..plain_hole()
    });
    s
}

fn profiled_plate() -> Solid {
    let mut s = solid(["1", "1", "6"], ["0", "0", "0"]);
    s.shape = SolidShape::Extrusion;
    s.material = "acrylic-sheet-3".into();
    s.profile = [(0, 0), (100, 0), (100, 30), (30, 30), (30, 60), (0, 60)]
        .map(|(x, y)| [Expr::from(x.to_string().as_str()), Expr::from(y.to_string().as_str())])
        .to_vec();
    s.holes.push(Hole {
        axis: Axis::Z,
        position: expr_list(["-35", "15", "0"]),
        diameter: "6".into(),
        pattern: Some(Pattern::Linear { count: "3".into(), step: expr_list(["35", "0", "0"]) }),
        ..plain_hole()
    });
    s
}

#[test]
fn a_pattern_makes_many_holes_from_one_definition() {
    let catalog = Catalog::builtin().unwrap();
    let mut plate = solid(["200", "10", "200"], ["0", "0", "0"]);
    plate.holes.push(Hole {
        position: expr_list(["80", "0", "0"]),
        diameter: "4".into(),
        pattern: Some(Pattern::Polar { count: "24".into(), center: expr_list(["0", "0", "0"]), sweep: None }),
        ..plain_hole()
    });
    let graph = product(&catalog, vec![("Plato", plate)]);
    let holes = &graph.parts[0].resolved.as_ref().unwrap().holes;
    assert_eq!(holes.len(), 24);
    assert!(holes[6].position[0].abs() < 0.02 && (holes[6].position[2].abs() - 80.0).abs() < 0.02, "a quarter turn: {:?}", holes[6].position);
    let radius = |h: &oswi_core::fabrication::ResolvedHole| h.position[0].hypot(h.position[2]);
    assert!(holes.iter().all(|h| (radius(h) - 80.0).abs() < 0.1));
}

#[test]
fn invalid_features_are_rejected_in_spanish() {
    let catalog = Catalog::builtin().unwrap();
    let add = |mutate: &dyn Fn(&mut Solid)| {
        let mut s = solid(["100", "10", "100"], ["0", "0", "0"]);
        mutate(&mut s);
        match ProductGraph::default().apply(&catalog, Patch::AddSolid { name: "x".into(), solid: s }) {
            Ok(_) => String::new(),
            Err(e) => e.to_string(),
        }
    };
    let sink = |head: Option<&str>| Hole { style: HoleStyle::Countersink, head_diameter: head.map(Expr::from), diameter: "4".into(), ..plain_hole() };
    assert!(add(&|s| s.holes.push(sink(None))).contains("head_diameter"));
    assert!(add(&|s| s.holes.push(sink(Some("3")))).contains("mayor que el diámetro"));
    assert!(add(&|s| s.holes.push(sink(Some("40")))).contains("no cabe"));
    assert!(add(&|s| s.holes.push(Hole { pattern: Some(Pattern::Linear { count: "1".into(), step: expr_list(["5", "0", "0"]) }), ..plain_hole() })).contains("entre 2 y 100"));
    assert!(add(&|s| s.holes.push(Hole { position: expr_list(["30", "0", "0"]), pattern: Some(Pattern::Linear { count: "5".into(), step: expr_list(["10", "0", "0"]) }), ..plain_hole() })).contains("se sale del borde"));
    assert!(add(&|s| { s.fillet = Some("1".into()); s.chamfer = Some("1".into()); }).contains("no los dos"));
    assert!(add(&|s| s.chamfer = Some("6".into())).contains("chaflán"));
    assert!(add(&|s| { s.shape = SolidShape::Revolve; s.profile = [(0, 0), (10, 0), (-5, 10)].map(|(a, b)| [Expr::from(a.to_string().as_str()), Expr::from(b.to_string().as_str())]).to_vec(); }).contains("radio"));
    assert!(add(&|s| { s.shape = SolidShape::Revolve; s.profile = [(0, 0), (10, 10), (10, 0), (0, 10)].map(|(a, b)| [Expr::from(a.to_string().as_str()), Expr::from(b.to_string().as_str())]).to_vec(); }).contains("se cruza"));
}

#[test]
fn designs_saved_before_the_new_features_still_load() {
    let old = r#"{"shape":"box","material":"plywood-birch-18","size":[100,18,50],"position":[0,0,0],
        "holes":[{"axis":"y","position":[0,0,0],"diameter":6}],"fillet":2}"#;
    let solid: Solid = serde_json::from_str(old).unwrap();
    assert_eq!(solid.chamfer, None);
    assert_eq!(solid.edges, oswi_core::fabrication::EdgeSelect::Auto);
    assert_eq!(solid.holes[0].style, HoleStyle::Plain);
    assert!(solid.holes[0].pattern.is_none());
}

/// Runs a little Python in the CAD venv to read back what was written. Returns its JSON.
fn inspect(script: &str, file: &std::path::Path) -> serde_json::Value {
    let python = find_cad_python().unwrap();
    let out = std::process::Command::new(python).arg("-I").arg("-c").arg(script).arg(file).output().unwrap();
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    serde_json::from_slice(&out.stdout).unwrap()
}

const READ_DXF: &str = r#"
import sys, json, ezdxf
from ezdxf import bbox
doc = ezdxf.readfile(sys.argv[1])
msp = doc.modelspace()
kinds = {}
for e in msp:
    kinds[e.dxftype()] = kinds.get(e.dxftype(), 0) + 1
box = bbox.extents(msp)
radii = sorted(round(e.dxf.radius, 2) for e in msp if e.dxftype() == "CIRCLE")
print(json.dumps({"kinds": kinds, "size": [box.size.x, box.size.y], "radii": radii}))
"#;

const READ_3MF: &str = r#"
import sys, json, zipfile, re
z = zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
model = [n for n in z.namelist() if n.lower().endswith(".model")]
text = z.read(model[0]).decode()
print(json.dumps({"model": model[0], "triangles": len(re.findall(r"<triangle ", text)), "vertices": len(re.findall(r"<vertex ", text)), "unit": re.search(r'unit="(\w+)"', text).group(1)}))
"#;

async fn build(parts: Vec<(&str, Solid)>, name: &str) -> (CadReport, std::path::PathBuf) {
    let catalog = Catalog::builtin().unwrap();
    let graph = product(&catalog, parts);
    let out = std::env::temp_dir().join(format!("oswi-{name}-{}", std::process::id()));
    let manifest = generate(&graph, &catalog, &out, &[]).await.unwrap();
    assert_eq!(manifest.cad_error, None);
    (manifest.cad.unwrap(), out)
}

fn file_of<'a>(cad: &'a CadReport, kind: &str) -> &'a str {
    &cad.files.iter().find(|f| f.kind == kind).unwrap_or_else(|| panic!("no {kind} file in {:?}", cad.files)).path
}

#[tokio::test]
async fn a_turned_bobbin_is_a_real_revolved_solid_with_a_3mf() {
    if find_cad_python().is_none() {
        eprintln!("skipped: CAD engine not installed");
        return;
    }
    let (cad, out) = build(vec![("Carrete", bobbin())], "bobbin").await;
    let part = &cad.parts[0];
    assert!(part.valid, "{part:?}");
    assert!(part.warnings.is_empty(), "{:?}", part.warnings);
    assert_eq!(cad.step_solids, 1);
    let pi = std::f64::consts::PI;
    let expected = pi * 400.0 * 6.0 + pi * 64.0 * 34.0 - 6.0 * 2.0 * pi * 2.25 * 3.0;
    assert!((part.volume_mm3 - expected).abs() < 5.0, "{} vs {expected}", part.volume_mm3);
    assert!(part.size_mm.iter().take(2).all(|d| (d - 40.0).abs() < 0.1) || (part.size_mm[1] - 40.0).abs() < 0.1, "{:?}", part.size_mm);
    assert!(std::fs::metadata(out.join(file_of(&cad, "stl"))).unwrap().len() > 1000);
    assert!(!cad.files.iter().any(|f| f.kind == "dxf"), "a turned part is not flat");
    let three = inspect(READ_3MF, &out.join(file_of(&cad, "3mf")));
    assert!(three["triangles"].as_u64().unwrap() > 100, "{three}");
    assert_eq!(three["unit"], "millimeter");
    let _ = std::fs::remove_dir_all(out);
}

#[tokio::test]
async fn a_countersunk_bracket_exports_its_outline_as_dxf() {
    if find_cad_python().is_none() {
        eprintln!("skipped: CAD engine not installed");
        return;
    }
    let (cad, out) = build(vec![("Escuadra", countersunk_bracket())], "bracket").await;
    let part = &cad.parts[0];
    assert!(part.valid, "{part:?}");
    assert_eq!(cad.step_solids, 1);
    // Plate minus three through holes minus the cone each countersink adds above the 3.4 mm bore.
    let pi = std::f64::consts::PI;
    let (r, head, h) = (1.7_f64, 3.25_f64, 1.55_f64);
    let cone = pi * h / 3.0 * (head * head + head * r + r * r) - pi * r * r * h;
    let expected = 60.0 * 2.0 * 40.0 - 3.0 * (pi * r * r * 2.0 + cone);
    assert!((part.volume_mm3 - expected).abs() < 3.0, "{} vs {expected}", part.volume_mm3);
    let dxf = inspect(READ_DXF, &out.join(file_of(&cad, "dxf")));
    assert_eq!(dxf["kinds"]["CIRCLE"], 3, "{dxf}");
    assert_eq!(dxf["kinds"]["LINE"], 4, "{dxf}");
    assert!((dxf["size"][0].as_f64().unwrap() - 60.0).abs() < 0.1 && (dxf["size"][1].as_f64().unwrap() - 40.0).abs() < 0.1, "{dxf}");
    assert!(dxf["radii"].as_array().unwrap().iter().all(|r| (r.as_f64().unwrap() - 1.7).abs() < 0.01));
    let _ = std::fs::remove_dir_all(out);
}

#[tokio::test]
async fn a_profiled_plate_exports_its_real_outline_not_a_rectangle() {
    if find_cad_python().is_none() {
        eprintln!("skipped: CAD engine not installed");
        return;
    }
    let (cad, out) = build(vec![("Placa en L", profiled_plate())], "plate").await;
    let part = &cad.parts[0];
    assert!(part.valid, "{part:?}");
    assert_eq!(cad.step_solids, 1);
    let expected = (100.0 * 30.0 + 30.0 * 30.0) * 6.0 - 3.0 * std::f64::consts::PI * 9.0 * 6.0;
    assert!((part.volume_mm3 - expected).abs() < 3.0, "{} vs {expected}", part.volume_mm3);
    let dxf = inspect(READ_DXF, &out.join(file_of(&cad, "dxf")));
    assert_eq!(dxf["kinds"]["LINE"], 6, "an L has six sides: {dxf}");
    assert_eq!(dxf["kinds"]["CIRCLE"], 3, "{dxf}");
    assert!((dxf["size"][0].as_f64().unwrap() - 100.0).abs() < 0.1 && (dxf["size"][1].as_f64().unwrap() - 60.0).abs() < 0.1, "{dxf}");
    assert!(!cad.files.iter().any(|f| f.kind == "3mf"), "3MF is only for printed parts");
    let _ = std::fs::remove_dir_all(out);
}

#[tokio::test]
async fn chamfers_and_fillets_follow_the_edges_that_were_asked_for() {
    if find_cad_python().is_none() {
        eprintln!("skipped: CAD engine not installed");
        return;
    }
    use oswi_core::fabrication::EdgeSelect;
    let block = |edges: EdgeSelect, chamfer: Option<&str>, fillet: Option<&str>| {
        let mut s = solid(["20", "20", "20"], ["0", "0", "0"]);
        s.material = "filament-pla".into();
        s.edges = edges;
        s.chamfer = chamfer.map(Expr::from);
        s.fillet = fillet.map(Expr::from);
        s
    };
    let parts = vec![
        ("Sharp", block(EdgeSelect::Auto, None, None)),
        ("Top chamfer", block(EdgeSelect::Top, Some("2"), None)),
        ("All chamfer", block(EdgeSelect::All, Some("2"), None)),
        ("Vertical fillet", block(EdgeSelect::Vertical, None, Some("3"))),
    ];
    let (cad, out) = build(parts, "edges").await;
    assert!(cad.parts.iter().all(|p| p.valid && p.warnings.is_empty()), "{:?}", cad.parts);
    let v: Vec<f64> = cad.parts.iter().map(|p| p.volume_mm3).collect();
    assert!((v[0] - 8000.0).abs() < 0.5);
    // Four top edges, each a 2 × 2 mm triangle 20 mm long, less where they meet at the corners.
    assert!(v[1] < 8000.0 - 100.0 && v[1] > 8000.0 - 170.0, "{v:?}");
    assert!(v[2] < v[1] - 100.0, "all 12 edges remove more than the 4 on top: {v:?}");
    // Four vertical edges rounded with r=3: (9 - 9π/4) mm² each, 20 mm long.
    let round = 4.0 * (9.0 - 9.0 * std::f64::consts::FRAC_PI_4) * 20.0;
    assert!((v[3] - (8000.0 - round)).abs() < 2.0, "{} vs {}", v[3], 8000.0 - round);
    let _ = std::fs::remove_dir_all(out);
}

// ---- Freeform shapes (sweep, loft) and textile patterns ----

fn section(kind: SectionKind, width: &str, thickness: &str) -> Section {
    Section { kind, width: Some(width.into()), thickness: Some(thickness.into()), radius: None, corner_radius: None, height: None, offset: None }
}

fn at_height(mut s: Section, height: &str, offset: [&str; 2]) -> Section {
    s.height = Some(height.into());
    s.offset = Some(offset.map(Expr::from));
    s
}

/// A shoulder strap: 30 x 3 mm webbing along a quarter circle of radius 200 mm.
fn curved_strap() -> Solid {
    let mut s = solid(["1", "1", "1"], ["0", "0", "0"]);
    s.shape = SolidShape::Sweep;
    s.material = "webbing-25".into();
    s.smooth = true;
    s.path = (0..=6)
        .map(|i| {
            let a = (i as f32 * 15.0).to_radians();
            [format!("{:.3}", 200.0 * a.cos()), format!("{:.3}", 200.0 * a.sin()), "0".to_owned()].map(|v| Expr::from(v.as_str()))
        })
        .collect();
    s.section = Some(section(SectionKind::Rect, "30", "3"));
    s
}

fn bag_body(top: &str) -> Solid {
    let mut s = solid(["1", "1", "1"], ["0", "0", "0"]);
    s.shape = SolidShape::Loft;
    s.material = "filament-pla".into();
    let mut base = section(SectionKind::Rect, "300", "120");
    base.corner_radius = Some("20".into());
    s.sections = vec![at_height(base, "0", ["0", "0"]), at_height(section(SectionKind::Ellipse, top, "100"), "400", ["0", "0"])];
    s
}

const READ_GLB: &str = r#"
import sys, json, trimesh
scene = trimesh.load(sys.argv[1], force="scene")
meshes = list(scene.geometry.values())
assert len(meshes) == 1
mesh = meshes[0]
lo, hi = mesh.bounds
material = mesh.visual.material
print(json.dumps({"extents": [float(v) for v in hi - lo], "faces": len(mesh.faces), "material": material.name, "color": [int(v) for v in material.baseColorFactor], "volume": float(mesh.volume)}))
"#;

#[tokio::test]
async fn a_strap_swept_along_a_curve_has_the_volume_a_glb_and_a_flat_strip_pattern() {
    if find_cad_python().is_none() {
        eprintln!("skipped: CAD engine not installed");
        return;
    }
    let (cad, out) = build(vec![("Tirante", curved_strap())], "strap").await;
    let part = &cad.parts[0];
    assert!(part.valid, "{part:?}");
    assert_eq!(cad.step_solids, 1, "the STEP file re-imports as one solid");
    let length = part.path_length_mm.unwrap();
    let quarter_circle = std::f64::consts::FRAC_PI_2 * 200.0;
    assert!((length - quarter_circle).abs() < quarter_circle * 0.01, "path {length} vs {quarter_circle}");
    assert!((part.volume_mm3 - 30.0 * 3.0 * length).abs() < 30.0 * 3.0 * length * 0.01, "{} vs area x length {}", part.volume_mm3, 90.0 * length);
    let glb = inspect(READ_GLB, &out.join(file_of(&cad, "glb")));
    let extents: Vec<f64> = glb["extents"].as_array().unwrap().iter().map(|v| v.as_f64().unwrap()).collect();
    for (got, want) in extents.iter().zip([201.5, 201.5, 30.0]) {
        assert!((got - want).abs() < 1.0, "GLB extents {extents:?}");
    }
    assert_eq!(glb["material"], Catalog::builtin().unwrap().material("webbing-25").unwrap().name.as_str());
    assert_eq!(glb["color"], serde_json::json!([47, 51, 56, 255]), "the webbing colour #2f3338");
    assert!(glb["faces"].as_u64().unwrap() > 100);
    assert!(cad.files.iter().any(|f| f.kind == "stl") && cad.files.iter().filter(|f| f.kind == "glb").count() == 1);
    // The strap unfolds to a strip: path length x perimeter of the profile, plus 10 mm each side.
    let patterns = cad.patterns.as_ref().expect("a textile strap has a pattern");
    assert_eq!(patterns.seam_allowance_mm, 10.0);
    assert!(patterns.notes.iter().any(|n| n.contains("aproximación")), "{:?}", patterns.notes);
    let dxf = inspect(READ_DXF, &out.join(file_of(&cad, "pattern_dxf")));
    let (w, h) = (dxf["size"][0].as_f64().unwrap(), dxf["size"][1].as_f64().unwrap());
    assert!((w - (length + 20.0)).abs() < 0.5 && (h - (66.0 + 20.0)).abs() < 0.5, "{dxf}");
    let _ = std::fs::remove_dir_all(out);
}

#[tokio::test]
async fn a_lofted_bag_body_matches_its_sections() {
    if find_cad_python().is_none() {
        eprintln!("skipped: CAD engine not installed");
        return;
    }
    let (cad, out) = build(vec![("Cuerpo", bag_body("260"))], "bag").await;
    let part = &cad.parts[0];
    assert!(part.valid, "{part:?}");
    assert_eq!(cad.step_solids, 1);
    for (got, want) in part.size_mm.iter().zip([300.0, 400.0, 120.0]) {
        assert!((got - want).abs() < 0.5, "{:?}", part.size_mm);
    }
    let glb = inspect(READ_GLB, &out.join(file_of(&cad, "glb")));
    let extents: Vec<f64> = glb["extents"].as_array().unwrap().iter().map(|v| v.as_f64().unwrap()).collect();
    for (got, want) in extents.iter().zip([300.0, 400.0, 120.0]) {
        assert!((got - want).abs() < 0.5, "GLB extents {extents:?}");
    }
    // The documented approximation (prismatoid between sections) is within 3% of the CAD volume.
    let graph = product(&Catalog::builtin().unwrap(), vec![("Cuerpo", bag_body("260"))]);
    let sections = &graph.parts[0].resolved.as_ref().unwrap().sections;
    let (a, b) = (sections[0].area() as f64, sections[1].area() as f64);
    let estimate = 400.0 / 3.0 * (a + b + (a * b).sqrt());
    assert!((part.volume_mm3 - estimate).abs() < estimate * 0.03, "{} vs {estimate}", part.volume_mm3);
    let _ = std::fs::remove_dir_all(out);
}

#[tokio::test]
async fn a_textile_rectangle_gets_a_dxf_with_the_seam_allowance() {
    if find_cad_python().is_none() {
        eprintln!("skipped: CAD engine not installed");
        return;
    }
    let mut front = solid(["350", "400", "1"], ["0", "0", "0"]);
    front.material = "canvas-cotton".into();
    let mut pocket = solid(["150", "1", "180"], ["0", "0", "0"]);
    pocket.material = "canvas-cotton".into();
    let (cad, out) = build(vec![("Frente", front), ("Bolsillo", pocket)], "pattern").await;
    let patterns = cad.patterns.as_ref().unwrap();
    assert_eq!(patterns.seam_allowance_mm, 10.0);
    assert_eq!(patterns.sheets.len(), 1);
    assert_eq!(patterns.sheets[0].fabric_width_mm, 1500.0);
    assert_eq!(patterns.sheets[0].pieces.len(), 2);
    assert!(patterns.sheets[0].pieces.iter().all(|p| !p.approximate));
    let pieces: Vec<_> = cad.files.iter().filter(|f| f.kind == "pattern_dxf").collect();
    assert_eq!(pieces.len(), 2, "{:?}", cad.files);
    let dxf = inspect(READ_DXF, &out.join(&pieces[0].path));
    assert!((dxf["size"][0].as_f64().unwrap() - 420.0).abs() < 0.01 && (dxf["size"][1].as_f64().unwrap() - 370.0).abs() < 0.01, "400 x 350 plus 2 x 10: {dxf}");
    assert_eq!(dxf["kinds"]["LWPOLYLINE"], 2, "cutting line and sewing line");
    assert!(cad.files.iter().any(|f| f.kind == "pattern_nest_dxf") && cad.files.iter().any(|f| f.kind == "pattern_nest_svg"));
    let svg = std::fs::read_to_string(out.join(file_of(&cad, "pattern_nest_svg"))).unwrap();
    assert!(svg.contains("<svg") && svg.matches("<path").count() == 4, "{svg}");
    assert!(cad.files.iter().all(|f| out.join(&f.path).is_file()));
    // The 1:1 PDF: a test page plus A4 tiles with 10 mm margins and 10 mm overlap: ceil(1490 / 180) = 9 columns, ceil(360 / 267) = 2 rows.
    let pdf = std::fs::read(out.join(file_of(&cad, "pattern_pdf"))).unwrap();
    assert!(pdf.starts_with(b"%PDF"));
    let pages = String::from_utf8_lossy(&pdf).matches("/Type /Page\n").count() + String::from_utf8_lossy(&pdf).matches("/Type /Page ").count();
    assert_eq!(pages, 1 + 9 * 2, "test sheet plus tiles");
    let _ = std::fs::remove_dir_all(out);
}

#[test]
fn freeform_shapes_are_checked_in_spanish() {
    let catalog = Catalog::builtin().unwrap();
    let add = |s: Solid| match ProductGraph::default().apply(&catalog, Patch::AddSolid { name: "x".into(), solid: s }) {
        Ok(_) => String::new(),
        Err(e) => e.to_string(),
    };
    assert_eq!(add(curved_strap()), "");
    assert_eq!(add(bag_body("260")), "");
    let mut few = curved_strap();
    few.path.truncate(2);
    assert!(add(few).contains("3 a 32 puntos"));
    let mut many = curved_strap();
    many.path = (0..33).map(|i| [format!("{}", i * 10), "0".to_owned(), "0".to_owned()].map(|v| Expr::from(v.as_str()))).collect();
    assert!(add(many).contains("3 a 32 puntos"));
    let mut bare = curved_strap();
    bare.section = None;
    assert!(add(bare).contains("necesita section"));
    let mut doubled = curved_strap();
    doubled.path[1] = doubled.path[0].clone();
    assert!(add(doubled).contains("menos de 0.5 mm"));
    let mut hairpin = curved_strap();
    hairpin.path = [["0", "0", "0"], ["100", "0", "0"], ["0", "5", "0"]].map(|p| p.map(Expr::from)).to_vec();
    assert!(add(hairpin).contains("giro"));
    let mut thin = curved_strap();
    thin.section = Some(section(SectionKind::Rect, "30", "-3"));
    assert!(add(thin).contains("entre 0 y"));
    let mut one = bag_body("260");
    one.sections.truncate(1);
    assert!(add(one).contains("2 a 8 secciones"));
    let mut flat = bag_body("260");
    flat.sections[1].height = Some("0".into());
    assert!(add(flat).contains("de abajo hacia arriba"));
    let mut round = bag_body("260");
    round.sections[0].corner_radius = Some("80".into());
    assert!(add(round).contains("corner_radius"));
    // Expressions work in every number.
    let mut named = bag_body("w - 40");
    named.sections[0].width = Some("w".into());
    let mut graph = ProductGraph::default();
    graph.apply(&catalog, Patch::SetParameter { name: "w".into(), label: None, value: 300.0, min: None, max: None }).unwrap();
    graph.apply(&catalog, Patch::AddSolid { name: "x".into(), solid: named }).unwrap();
    assert_eq!(graph.parts[0].resolved.as_ref().unwrap().size[0], 300.0);
}

#[test]
fn freeform_shapes_have_a_weight_and_old_designs_load_without_them() {
    let catalog = Catalog::builtin().unwrap();
    let density = catalog.material("filament-pla").unwrap().density_kg_m3.unwrap() as f64;
    let mut strap = curved_strap();
    strap.material = "filament-pla".into();
    let graph = product(&catalog, vec![("Tirante", strap), ("Cuerpo", bag_body("260"))]);
    let result = simulate(&graph, &catalog);
    assert!(result.weight.unknown.is_empty() && result.weight.counted == 2, "{:?}", result.weight);
    let kg = |name: &str| result.weight.heaviest.iter().find(|w| w.name == name).unwrap().kg as f64;
    let strap_kg = 90.0 * std::f64::consts::FRAC_PI_2 * 200.0 * density / 1e9;
    assert!((kg("Tirante") - strap_kg).abs() < strap_kg * 0.02, "{} vs {strap_kg}", kg("Tirante"));
    assert!(kg("Cuerpo") > 0.5, "{}", kg("Cuerpo"));
    let old = r#"{"shape":"sling","material":"canvas-cotton","size":[1,1,1],"position":[0,0,0]}"#;
    let solid: Solid = serde_json::from_str(old).unwrap();
    assert!(solid.path.is_empty() && solid.sections.is_empty() && solid.section.is_none() && !solid.smooth);
}

#[test]
fn a_strap_or_hook_modelled_as_a_box_gets_an_info_hint_to_use_sweep() {
    let catalog = Catalog::builtin().unwrap();
    let mut flat = solid(["38", "3", "400"], ["0", "0", "0"]);
    flat.material = "webbing-25".into();
    let graph = product(&catalog, vec![("Tirante izquierdo", flat.clone()), ("Casa del panel", flat.clone()), ("Panel trasero", flat)]);
    let findings = check(&graph, &catalog);
    let hint = findings.iter().find(|f| f.rule == "curved_part_as_box").expect("the strap is flagged");
    assert_eq!(hint.severity, Severity::Info);
    assert_eq!(hint.parts.len(), 1, "only the strap: {hint:?}");
    // The same strap as a real sweep raises nothing.
    let graph = product(&catalog, vec![("Tirante izquierdo", curved_strap())]);
    assert!(check(&graph, &catalog).iter().all(|f| f.rule != "curved_part_as_box"));
}

#[test]
fn a_shelf_side_panel_comes_in_sideways() {
    let catalog = Catalog::builtin().unwrap();
    let mut graph = ProductGraph::default();
    let apply = |graph: &mut ProductGraph, patch| graph.apply(&catalog, patch).unwrap();
    apply(&mut graph, Patch::AddSolid { name: "Shelf".into(), solid: solid(["564", "18", "300"], ["0", "100", "0"]) });
    apply(&mut graph, Patch::AddSolid { name: "Left side".into(), solid: solid(["18", "400", "300"], ["-291", "0", "0"]) });
    let ids: Vec<String> = graph.parts.iter().map(|p| p.id.clone()).collect();
    apply(&mut graph, Patch::AddJoint { a: ids[0].clone(), b: ids[1].clone(), hardware: None, count: 1, glue: true });
    let joins = assembly::plan(&graph, &[]);
    assert_eq!(joins.len(), 1);
    let coming = assembly::insertion(&graph, &joins[0]);
    assert_eq!(coming.len(), 1);
    assert_eq!(coming[0].part, ids[1], "the side panel is the one that moves");
    assert_eq!(coming[0].direction, [-1.0, 0.0, 0.0], "it comes in from the left, not from above");
    assert!(coming[0].distance >= 80.0 && coming[0].distance <= 500.0);
}

#[test]
fn a_screw_enters_along_its_own_axis_from_its_head_side() {
    let (catalog, graph) = desk();
    let steps = plan(&graph, &catalog).steps;
    let mut checked = 0;
    for step in steps.iter().filter(|s| s.phase == "assemble") {
        assert_eq!(step.fastener_insertion.len(), step.fasteners.len());
        assert!(!step.insertion.is_empty(), "a step that joins parts says how they come in");
        for (f, run) in step.fasteners.iter().zip(&step.fastener_insertion) {
            assert_eq!(run.direction, f.direction.map(|d| -d), "starts outside the head and travels along the axis");
            assert!(run.distance >= 25.0 && run.distance <= 80.0);
            checked += 1;
        }
        assert!(step.insertion.iter().all(|i| i.direction.iter().filter(|d| **d != 0.0).count() == 1), "parts travel along one axis");
    }
    assert!(checked > 0);
}

// ---- Print preparation: profile, process, fit and mesh checks on non-desk products ----

async fn print_build(parts: Vec<(&str, Solid)>, name: &str, bed: [f32; 3]) -> (ProductGraph, crate::Manifest, std::path::PathBuf) {
    let catalog = Catalog::builtin().unwrap();
    let graph = product(&catalog, parts);
    let out = std::env::temp_dir().join(format!("oswi-{name}-{}", std::process::id()));
    let workshop = Workshop { configured: true, printer_bed_mm: Some(bed), ..Workshop::default() };
    let manifest = generate_with(&graph, &catalog, &out, &[], &workshop.print_settings()).await.unwrap();
    assert_eq!(manifest.cad_error, None);
    (graph, manifest, out)
}

fn rules(manifest: &crate::Manifest, graph: &ProductGraph) -> Vec<String> {
    manifest.findings(graph).into_iter().map(|f| f.rule).collect()
}

fn pla(mut s: Solid) -> Solid {
    s.material = "filament-pla".into();
    s
}

fn t_bracket() -> Solid {
    let mut s = pla(solid(["1", "1", "30"], ["0", "0", "0"]));
    s.shape = SolidShape::Extrusion;
    s.profile = [(0, 0), (60, 0), (60, 6), (36, 6), (36, 40), (24, 40), (24, 6), (0, 6)]
        .map(|(x, y)| [Expr::from(x.to_string().as_str()), Expr::from(y.to_string().as_str())])
        .to_vec();
    s
}

#[tokio::test]
async fn an_overhanging_bracket_gets_the_orientation_with_least_overhang() {
    if find_cad_python().is_none() {
        eprintln!("skipped: CAD engine not installed");
        return;
    }
    let (graph, manifest, out) = print_build(vec![("Soporte en T", t_bracket())], "tbracket", [220.0, 220.0, 250.0]).await;
    let print = manifest.cad.as_ref().unwrap().parts[0].print.as_ref().expect("a printed part is analysed");
    assert!(print.worst_overhang_mm2 > 100.0, "some orientation must overhang: {print:?}");
    assert!(print.overhang_area_mm2 < print.worst_overhang_mm2 / 2.0, "{print:?}");
    assert!(print.orientations.iter().all(|o| o.overhang_area_mm2 >= print.overhang_area_mm2 - 1.0));
    assert!(print.contact_area_mm2 > 100.0);
    assert!(rules(&manifest, &graph).contains(&"print_orientation".to_string()));
    // The file really is in the chosen orientation: sits on the bed.
    let stl = inspect("import sys,json,trimesh\nm=trimesh.load(sys.argv[1])\nprint(json.dumps({'zmin':float(m.bounds[0][2]),'height':float(m.extents[2])}))", &out.join(file_of(manifest.cad.as_ref().unwrap(), "stl")));
    assert!(stl["zmin"].as_f64().unwrap().abs() < 0.01, "{stl}");
    assert!((stl["height"].as_f64().unwrap() - print.oriented_size_mm[2]).abs() < 0.1, "{stl} vs {print:?}");
    // The manifest on disk records the choice.
    let text = std::fs::read_to_string(out.join("manifest.json")).unwrap();
    assert!(text.contains("\"up\""));
    let _ = std::fs::remove_dir_all(out);
}

#[tokio::test]
async fn a_300_mm_part_on_a_220_mm_bed_is_told_to_split() {
    if find_cad_python().is_none() {
        eprintln!("skipped: CAD engine not installed");
        return;
    }
    let (graph, manifest, out) = print_build(vec![("Riel", pla(solid(["300", "20", "10"], ["0", "0", "0"])))], "rail", [220.0, 220.0, 250.0]).await;
    let found = manifest.findings(&graph);
    assert!(!found.iter().any(|f| f.rule == "print_too_big"), "one finding per problem");
    // The oversize error comes from the workshop check, which now carries the split plan.
    let workshop = Workshop { configured: true, printer_bed_mm: Some([220.0, 220.0, 250.0]), ..Workshop::default() };
    let big = workshop.check(&graph, &Catalog::builtin().unwrap()).into_iter().find(|f| f.rule == "printer_too_small").expect("must flag the size");
    assert_eq!(big.severity, Severity::Error);
    assert!(big.suggestion.contains("2 piezas") && big.suggestion.contains("150"), "{}", big.suggestion);
    let print = manifest.cad.as_ref().unwrap().parts[0].print.as_ref().unwrap();
    assert_eq!(print.fits_bed, Some(false));
    let _ = std::fs::remove_dir_all(out);
}

#[tokio::test]
async fn a_0_4_mm_wall_is_flagged_as_thin() {
    if find_cad_python().is_none() {
        eprintln!("skipped: CAD engine not installed");
        return;
    }
    let (graph, manifest, out) = print_build(vec![("Lámina", pla(solid(["40", "0.4", "40"], ["0", "0", "0"])))], "film", [220.0, 220.0, 250.0]).await;
    let print = manifest.cad.as_ref().unwrap().parts[0].print.as_ref().unwrap();
    assert!((print.min_wall_mm.unwrap() - 0.4).abs() < 0.05, "{print:?}");
    let found = manifest.findings(&graph);
    let thin = found.iter().find(|f| f.rule == "print_thin_wall").expect("thin wall");
    assert!(thin.message.contains("pared"), "{}", thin.message);
    // A solid 10 mm block is not flagged.
    let (graph, manifest, out2) = print_build(vec![("Bloque", pla(solid(["40", "10", "40"], ["0", "0", "0"])))], "block", [220.0, 220.0, 250.0]).await;
    assert!(!rules(&manifest, &graph).contains(&"print_thin_wall".to_string()));
    let _ = std::fs::remove_dir_all(out);
    let _ = std::fs::remove_dir_all(out2);
}

#[test]
fn split_to_fit_cuts_into_equal_pieces() {
    let plan = split_to_fit([300.0, 20.0, 10.0], [220.0, 220.0, 250.0]).unwrap();
    assert_eq!((plan.pieces, plan.cuts_mm.clone()), (2, vec![150.0]));
    let plan = split_to_fit([500.0, 20.0, 10.0], [220.0, 200.0, 250.0]).unwrap();
    assert_eq!((plan.pieces, plan.cuts_mm.len()), (3, 2));
    assert!(split_to_fit([200.0, 20.0, 10.0], [220.0, 220.0, 250.0]).is_none());
}

#[test]
fn printer_defaults_are_flagged_and_user_values_are_not() {
    let blank = PrinterProfile::default().resolve(None);
    assert_eq!((blank.nozzle_mm, blank.min_wall_mm, blank.overhang_deg), (0.4, 0.8, 45.0));
    assert!(blank.defaulted.contains(&"clearance_mm".to_string()));
    let own = PrinterProfile { nozzle_mm: Some(0.6), clearance_mm: Some(0.3), ..Default::default() }.resolve(None);
    assert_eq!((own.nozzle_mm, own.clearance_mm, own.min_wall_mm), (0.6, 0.3, 1.2000001));
    assert!(!own.defaulted.contains(&"nozzle_mm".to_string()) && own.defaulted.contains(&"min_wall_mm".to_string()));
    // Nonsense values fall back to the flagged default instead of being trusted.
    assert!(PrinterProfile { nozzle_mm: Some(-1.0), ..Default::default() }.resolve(None).defaulted.contains(&"nozzle_mm".to_string()));
    assert!(DEFAULTS_NOTE.contains("confirmada"));
}

#[test]
fn processes_come_from_the_catalog_with_a_fallback() {
    use oswi_catalog::Process;
    let catalog = Catalog::builtin().unwrap();
    let has = |id: &str, p| catalog.material(id).unwrap().has_process(p);
    assert!(has("filament-pla", Process::FdmPrint) && has("canvas-cotton", Process::Sew) && has("plywood-birch-18", Process::Wood));
    assert!(has("acrylic-sheet-3", Process::Laser) && !has("acrylic-sheet-3", Process::FdmPrint));
    assert!(!Process::Weld.supported() && Process::Laser.supported());
}

#[test]
fn holes_that_receive_a_shaft_get_the_clearance_and_a_joint_can_override_it() {
    let catalog = Catalog::builtin().unwrap();
    let mut hub = pla(solid(["30", "10", "30"], ["0", "0", "0"]));
    hub.holes.push(Hole { diameter: "8".into(), purpose: "eje del motor".into(), ..plain_hole() });
    hub.holes.push(Hole { diameter: "5".into(), purpose: "decoración".into(), position: ["10".into(), "0".into(), "0".into()], ..plain_hole() });
    let graph = product(&catalog, vec![("Cubo", hub)]);
    let diameters = |settings: &PrintSettings, graph: &ProductGraph| -> Vec<f64> {
        job_parts_with(graph, &catalog, settings)[0]["features"].as_array().unwrap().iter().map(|h| h["diameter"].as_f64().unwrap()).collect()
    };
    let settings = PrinterProfile { clearance_mm: Some(0.25), ..Default::default() }.resolve(None);
    let got = diameters(&settings, &graph);
    assert!((got[0] - 8.25).abs() < 1e-6 && (got[1] - 5.0).abs() < 1e-6, "{got:?}");
    // The product parameter replaces the profile value.
    let mut with_param = graph.clone();
    with_param.parameters.push(serde_json::from_str(r#"{"name":"clearance_mm","label":"holgura","value":0.4}"#).expect("parameter shape"));
    assert!((diameters(&settings, &with_param)[0] - 8.4).abs() < 1e-6);
    assert_eq!(clearance_for(&graph, &graph.parts[0], 0.25), 0.25);
}

// ---- Print plates ----

fn printed_box(size: [&str; 3], material: &str) -> Solid {
    let mut s = solid(size, ["0", "0", "0"]);
    s.material = material.into();
    s
}

fn fake_manifest(graph: &ProductGraph, volume_mm3: f64, size: [f64; 3]) -> Manifest {
    let parts = graph
        .parts
        .iter()
        .map(|p| PartReport { id: p.id.clone(), valid: true, volume_mm3, size_mm: size, warnings: Vec::new(), path_length_mm: None, print: None, print_size_mm: Some(size) })
        .collect();
    Manifest { fingerprint: "f".into(), files: Vec::new(), cad: Some(CadReport { parts, ..Default::default() }), cad_error: None, outdated: false, print_settings: None }
}

#[test]
fn plate_mass_comes_from_volume_and_catalog_density_never_a_guess() {
    let catalog = Catalog::builtin().unwrap();
    let graph = product(&catalog, vec![("A", printed_box(["40", "10", "30"], "filament-pla")), ("B", printed_box(["40", "10", "30"], "filament-asa"))]);
    let manifest = fake_manifest(&graph, 12_000.0, [40.0, 30.0, 10.0]);
    let plan = plate_plan(&graph, &catalog, Some(&manifest), Some([220.0, 220.0, 250.0])).unwrap();
    assert_eq!(plan.status, "ready");
    let pla = plan.materials.iter().find(|m| m.material == "filament-pla").unwrap();
    assert_eq!(pla.plates.len(), 1);
    // 12 cm3 x 1.24 g/cm3 (catalog, with its source)
    assert_eq!(pla.plates[0].grams, Some(14.9));
    assert!(pla.density_source.is_some());
    let asa = plan.materials.iter().find(|m| m.material == "filament-asa").unwrap();
    assert_eq!(asa.plates[0].grams, None, "ASA has no sourced density in the catalog");
    assert_eq!(plan.plate_count(), 2, "two filaments never share a plate");
}

#[test]
fn plates_need_a_printer_current_files_and_flag_oversize_parts() {
    let catalog = Catalog::builtin().unwrap();
    let graph = product(&catalog, vec![("Pequeña", printed_box(["40", "10", "30"], "filament-pla")), ("Enorme", printed_box(["400", "10", "30"], "filament-pla"))]);
    let mut manifest = fake_manifest(&graph, 1000.0, [40.0, 30.0, 10.0]);
    manifest.cad.as_mut().unwrap().parts[1].print_size_mm = Some([400.0, 30.0, 10.0]);
    assert_eq!(plate_plan(&graph, &catalog, Some(&manifest), None).unwrap().status, "no_bed");
    assert_eq!(plate_plan(&graph, &catalog, None, Some([220.0, 220.0, 250.0])).unwrap().status, "no_files");
    let mut old = manifest.clone();
    old.outdated = true;
    assert_eq!(plate_plan(&graph, &catalog, Some(&old), Some([220.0, 220.0, 250.0])).unwrap().status, "outdated");
    let plan = plate_plan(&graph, &catalog, Some(&manifest), Some([220.0, 220.0, 250.0])).unwrap();
    assert_eq!(plan.oversize.len(), 1);
    assert_eq!(plan.oversize[0].name, "Enorme");
    assert_eq!(plan.plate_count(), 1);
    let (catalog2, desk_graph) = desk();
    assert!(plate_plan(&desk_graph, &catalog2, None, Some([220.0, 220.0, 250.0])).is_none(), "nothing printed, no plates");
}

const READ_PLATE: &str = r#"
import sys, json, zipfile, re
z = zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
text = z.read("3D/3dmodel.model").decode()
pts = [tuple(float(v) for v in m) for m in re.findall(r'<vertex x="([-\d.e]+)" y="([-\d.e]+)" z="([-\d.e]+)"', text)]
objects = len(re.findall(r"<object ", text))
items = len(re.findall(r"<item ", text))
tris = len(re.findall(r"<triangle ", text))
print(json.dumps({"parts": objects, "items": items, "triangles": tris, "unit": re.search(r'unit="(\w+)"', text).group(1), "low": [min(p[i] for p in pts) for i in range(3)], "high": [max(p[i] for p in pts) for i in range(3)]}))
"#;

#[tokio::test]
async fn plate_3mf_holds_every_part_inside_the_bed_and_is_listed() {
    if find_cad_python().is_none() {
        eprintln!("skipped: CAD engine not installed");
        return;
    }
    let catalog = Catalog::builtin().unwrap();
    let graph = product(
        &catalog,
        vec![
            ("Carrete", bobbin()),
            ("Tapa", printed_box(["60", "20", "50"], "filament-pla")),
            ("Base", printed_box(["70", "12", "45"], "filament-pla")),
            ("Gancho", printed_box(["30", "10", "25"], "filament-petg")),
            ("Enorme", printed_box(["300", "10", "20"], "filament-pla")),
        ],
    );
    let out = std::env::temp_dir().join(format!("oswi-plate-{}", std::process::id()));
    let manifest = generate(&graph, &catalog, &out, &[]).await.unwrap();
    assert_eq!(manifest.cad_error, None);
    let bed = [100.0_f32, 100.0, 120.0];
    let manifest = export_plates(&graph, &catalog, &out, Some(bed)).await.unwrap();
    let plan = plate_plan(&graph, &catalog, Some(&manifest), Some(bed)).unwrap();
    assert_eq!(plan.oversize.len(), 1, "{:?}", plan.oversize);
    assert_eq!(plan.oversize[0].name, "Enorme");
    assert!(plan.plate_count() >= 2, "{} plates", plan.plate_count());
    let listed: Vec<&str> = manifest.files.iter().filter(|f| f.kind == "plate_3mf").map(|f| f.path.as_str()).collect();
    assert_eq!(listed.len(), plan.plate_count(), "{listed:?}");
    let mut parts_on_plates = 0;
    for material in &plan.materials {
        for plate in &material.plates {
            let file = plate.file.as_ref().expect("the plan finds its 3MF");
            let found = inspect(READ_PLATE, &out.join(file));
            assert_eq!(found["parts"].as_u64().unwrap() as usize, plate.slots.len(), "{found}");
            assert_eq!(found["items"], found["parts"], "every object is on the build plate");
            assert_eq!(found["unit"], "millimeter");
            assert!(found["triangles"].as_u64().unwrap() > 10, "{found}");
            parts_on_plates += plate.slots.len();
            let (low, high) = (found["low"].as_array().unwrap(), found["high"].as_array().unwrap());
            for axis in 0..3 {
                assert!(low[axis].as_f64().unwrap() >= -0.01, "{found}");
                assert!(high[axis].as_f64().unwrap() <= bed[axis] as f64 + 0.01, "{found} outside the {bed:?} bed");
            }
            assert!(low[2].as_f64().unwrap().abs() < 0.01, "parts sit on the bed: {found}");
        }
    }
    assert_eq!(parts_on_plates, 4, "every part but the oversize one is on a plate");
    // A different printer means a different plate file name, so the old 3MF is never shown as current.
    let other = plate_plan(&graph, &catalog, Some(&manifest), Some([150.0, 150.0, 120.0])).unwrap();
    assert!(other.materials.iter().flat_map(|m| &m.plates).all(|p| p.file.is_none()));
    let _ = std::fs::remove_dir_all(out);
}
