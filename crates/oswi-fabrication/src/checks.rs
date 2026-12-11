use crate::layout::{dimensions, plan_stock};
use crate::made_parts;
use oswi_catalog::{Catalog, Form};
use oswi_core::fabrication::SolidShape;
use oswi_core::graph::Part;
use oswi_core::{Finding, ProductGraph, Severity};

const TOUCH_MM: f32 = 1.0;

fn finding(rule: &str, severity: Severity, message: String, suggestion: &str, parts: Vec<String>) -> Finding {
    Finding { rule: rule.into(), severity, message, suggestion: suggestion.into(), parts }
}

pub(crate) fn bounds(part: &Part) -> Option<([f32; 3], [f32; 3])> {
    let r = part.resolved.as_ref()?;
    let [sx, sy, sz] = r.size;
    let mut low = [f32::MAX; 3];
    let mut high = [f32::MIN; 3];
    for corner in 0..8 {
        let mut p = [
            if corner & 1 == 0 { -sx / 2.0 } else { sx / 2.0 },
            if corner & 2 == 0 { 0.0 } else { sy },
            if corner & 4 == 0 { -sz / 2.0 } else { sz / 2.0 },
        ];
        for axis in [2, 1, 0] {
            let (sin, cos) = part.rotation[axis].to_radians().sin_cos();
            let (a, b) = ((axis + 1) % 3, (axis + 2) % 3);
            (p[a], p[b]) = (p[a] * cos - p[b] * sin, p[a] * sin + p[b] * cos);
        }
        for i in 0..3 {
            low[i] = low[i].min(p[i] + r.position[i]);
            high[i] = high[i].max(p[i] + r.position[i]);
        }
    }
    Some((low, high))
}

fn fills_its_bounds(part: &Part) -> bool {
    let square = part.rotation.iter().all(|r| (r / 90.0 - (r / 90.0).round()).abs() < 0.001);
    square && part.solid.as_ref().is_some_and(|s| s.shape == SolidShape::Box && s.fillet.is_none())
}

fn through_walls(graph: &ProductGraph, catalog: &Catalog) -> Vec<Finding> {
    let mut out = Vec::new();
    let cases: Vec<(&Part, f32)> = graph.parts.iter().filter_map(|p| Some((p, p.resolved.as_ref()?.wall?))).collect();
    for part in &graph.parts {
        let Some(component) = part.catalog_id.as_deref().and_then(|id| catalog.get(id)) else { continue };
        let mut size = component.dimensions_mm;
        if (part.rotation[1].rem_euclid(180.0) - 90.0).abs() < 1.0 {
            size.swap(0, 2);
        }
        let [x, y, z] = part.position;
        let low = [x - size[0] / 2.0, y, z - size[2] / 2.0];
        let high = [x + size[0] / 2.0, y + size[1], z + size[2] / 2.0];
        for &(case, wall) in &cases {
            let Some((outer_low, outer_high)) = bounds(case) else { continue };
            let touches = (0..3).all(|k| high[k] > outer_low[k] + TOUCH_MM && low[k] < outer_high[k] - TOUCH_MM);
            let inside = (0..3).all(|k| {
                let floor = outer_low[k] + wall - TOUCH_MM;
                let ceiling = if k == 1 { f32::MAX } else { outer_high[k] - wall + TOUCH_MM };
                low[k] >= floor && high[k] <= ceiling
            });
            if touches && !inside {
                out.push(finding(
                    "component_in_wall",
                    Severity::Error,
                    format!("{} runs into the wall of {}.", part.name, case.name),
                    "Move it fully inside the case, or make the case bigger. The inside floor is one wall thickness above the bottom of the case.",
                    vec![part.id.clone(), case.id.clone()],
                ));
            }
        }
    }
    out
}

pub fn check(graph: &ProductGraph, catalog: &Catalog) -> Vec<Finding> {
    let made: Vec<_> = made_parts(graph, catalog).collect();
    let mut out = Vec::new();
    if made.is_empty() {
        return out;
    }

    for (part, material) in &made {
        let [_, width, thickness] = dimensions(part, material);
        match (material.form, material.thickness_mm, material.width_mm) {
            (Form::Sheet, Some(t), _) if (thickness - t).abs() > 0.6 => out.push(finding(
                "wrong_thickness",
                Severity::Error,
                format!("{} is {thickness} mm thick, but {} is {t} mm.", part.name, material.name),
                "Make one of its sizes match the sheet thickness, or choose another material.",
                vec![part.id.clone()],
            )),
            (Form::Board, Some(t), Some(w)) => {
                let mut section = [width, thickness];
                section.sort_by(f32::total_cmp);
                let mut stock = [t, w];
                stock.sort_by(f32::total_cmp);
                if (section[0] - stock[0]).abs() > 0.6 || (section[1] - stock[1]).abs() > 0.6 {
                    out.push(finding(
                        "wrong_section",
                        Severity::Error,
                        format!("{} is {} × {} mm across, but {} is {} × {} mm.", part.name, section[0], section[1], material.name, stock[0], stock[1]),
                        "Use the board's own cross-section, or cut it from a sheet.",
                        vec![part.id.clone()],
                    ));
                }
            }
            _ => {}
        }
    }

    for stock in plan_stock(graph, catalog).1 {
        for id in &stock.too_big {
            let name = graph.part(id).map_or(id.as_str(), |p| p.name.as_str());
            out.push(finding(
                "bigger_than_stock",
                Severity::Error,
                format!("{name} does not fit on one piece of {} ({} × {} mm).", stock.name, stock.length_mm, stock.width_mm),
                "Make it smaller or split it into two parts.",
                vec![id.clone()],
            ));
        }
    }

    for (i, (a, _)) in made.iter().enumerate() {
        for (b, _) in made[i + 1..].iter().filter(|(b, _)| fills_its_bounds(a) && fills_its_bounds(b)) {
            let (Some(p), Some(q)) = (bounds(a), bounds(b)) else { continue };
            let depth = (0..3).map(|k| p.1[k].min(q.1[k]) - p.0[k].max(q.0[k])).fold(f32::MAX, f32::min);
            if depth > 0.5 {
                out.push(finding(
                    "parts_overlap",
                    Severity::Error,
                    format!("{} and {} occupy the same space (by {:.0} mm).", a.name, b.name, depth.max(1.0)),
                    "Move or shorten one of them so they only touch.",
                    vec![a.id.clone(), b.id.clone()],
                ));
            }
        }
    }

    for joint in &graph.joints {
        let (Some(a), Some(b)) = (graph.part(&joint.a), graph.part(&joint.b)) else { continue };
        let (Some(p), Some(q)) = (bounds(a), bounds(b)) else { continue };
        let gap = (0..3).map(|k| p.0[k].max(q.0[k]) - p.1[k].min(q.1[k])).fold(f32::MIN, f32::max);
        if gap > TOUCH_MM {
            out.push(finding(
                "joint_gap",
                Severity::Error,
                format!("{} and {} are joined but sit {:.0} mm apart.", a.name, b.name, gap),
                "Move them so their faces touch, or remove the joint.",
                vec![a.id.clone(), b.id.clone()],
            ));
        }
    }

    if made.len() > 1 {
        for (part, material) in &made {
            if material.form != Form::Filament && !graph.joints.iter().any(|j| j.a == part.id || j.b == part.id) {
                out.push(finding(
                    "not_joined",
                    Severity::Warning,
                    format!("Nothing holds {} to the rest.", part.name),
                    "Add a joint, or say in the notes that it is meant to be loose.",
                    vec![part.id.clone()],
                ));
            }
        }
    }

    if made.iter().any(|(_, m)| matches!(m.form, Form::Sheet | Form::Board)) {
        out.push(finding(
            "strength_not_calculated",
            Severity::Info,
            "Strength is not calculated. Nobody has checked how much weight this can hold, how much it sags or whether it can tip over.".into(),
            "Load it gradually the first time, and ask someone experienced before it carries people or anything heavy.",
            Vec::new(),
        ));
    }
    out.sort_by_key(|f| f.severity);
    out.extend(crate::fasteners::layout(graph, catalog).findings);
    out.extend(through_walls(graph, catalog));
    out
}
