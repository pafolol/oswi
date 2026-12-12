use crate::layout::{dimensions, plan_stock};
use crate::made_parts;
use oswi_catalog::{Catalog, Form, Process};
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
                    format!("{} choca con la pared de {}.", part.name, case.name),
                    "Muévela por completo adentro de la caja, o haz la caja más grande. El piso de adentro está a un grosor de pared por encima de la base de la caja.",
                    vec![part.id.clone(), case.id.clone()],
                ));
            }
        }
    }
    out
}

/// Parts joined to each other but to nothing else, such as a mechanism that never got fixed to its frame.
fn loose_groups(graph: &ProductGraph, catalog: &Catalog) -> Vec<Finding> {
    let mut groups: Vec<Vec<&str>> = Vec::new();
    for joint in &graph.joints {
        let (a, b) = (joint.a.as_str(), joint.b.as_str());
        let (touching, mut rest): (Vec<_>, Vec<_>) = groups.into_iter().partition(|g| g.contains(&a) || g.contains(&b));
        let mut merged: Vec<&str> = touching.into_iter().flatten().collect();
        for id in [a, b] {
            if !merged.contains(&id) {
                merged.push(id);
            }
        }
        rest.push(merged);
        groups = rest;
    }
    let made: Vec<&str> = made_parts(graph, catalog).map(|(p, _)| p.id.as_str()).collect();
    // A crank or a wheel that is declared to move is loose on purpose.
    let moves = |id: &&str| graph.motions.iter().any(|m| m.parts.iter().any(|p| p == id));
    groups.retain(|g| g.iter().any(|id| made.contains(id)) && !g.iter().all(moves));
    groups.sort_by_key(|g| std::cmp::Reverse(g.len()));
    groups
        .into_iter()
        .skip(1)
        .filter_map(|group| {
            let first = graph.part(group.iter().find(|id| made.contains(id))?)?;
            Some(finding(
                "loose_group",
                Severity::Warning,
                format!("{} y lo que va unido a ella ({} piezas en total) no están sujetas al resto.", first.name, group.len()),
                "Une ese conjunto a la estructura principal, o anota que está pensado para quitarse.",
                group.iter().map(|id| (*id).to_owned()).collect(),
            ))
        })
        .collect()
}

/// Names that usually belong to something curved. Matched as whole words (or the stem for `curv`), so `casa` or `masa` never match.
const CURVED_WORDS: [&str; 14] =
    ["strap", "straps", "tirante", "tirantes", "asa", "asas", "handle", "gancho", "ganchos", "hook", "hooks", "correa", "correas", "manija"];

/// A part named like a strap, handle or hook but modelled as a plain box: a hint, never an error,
/// because a flat strap or a straight bar is sometimes exactly right.
fn straight_curved_things(graph: &ProductGraph) -> Option<Finding> {
    let lowered = |name: &str| name.to_lowercase();
    let suspects: Vec<&Part> = graph
        .parts
        .iter()
        .filter(|p| p.solid.as_ref().is_some_and(|s| s.shape == SolidShape::Box))
        .filter(|p| {
            let name = lowered(&p.name);
            name.contains("curv") || name.split(|c: char| !c.is_alphanumeric()).any(|w| CURVED_WORDS.contains(&w))
        })
        .collect();
    if suspects.is_empty() {
        return None;
    }
    let names: Vec<&str> = suspects.iter().map(|p| p.name.as_str()).collect();
    Some(finding(
        "curved_part_as_box",
        Severity::Info,
        format!("{} se modela como caja recta, pero por su nombre podría ser algo curvo.", names.join(", ")),
        "Si en la realidad se curva (un tirante sobre el hombro, un asa, un gancho), modélala con la forma sweep y una trayectoria; si de verdad es recta y plana, ignora este aviso.",
        suspects.iter().map(|p| p.id.clone()).collect(),
    ))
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
                format!("{} tiene {thickness} mm de grosor, pero {} tiene {t} mm.", part.name, material.name),
                "Haz que una de sus medidas coincida con el grosor del tablero, o elige otro material.",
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
                        format!("{} mide {} × {} mm de sección, pero {} mide {} × {} mm.", part.name, section[0], section[1], material.name, stock[0], stock[1]),
                        "Usa la sección propia de la tabla, o córtala de un tablero.",
                        vec![part.id.clone()],
                    ));
                }
            }
            _ => {}
        }
    }

    // Laser is declared on the material; only a flat part has an outline to send to the cutter.
    for (part, material) in &made {
        let (Some(solid), Some(r)) = (part.solid.as_ref(), part.resolved.as_ref()) else { continue };
        if material.has_process(Process::Laser) && !crate::cad::is_flat(material.form, solid.shape, r.size) {
            out.push(finding(
                "laser_not_flat",
                Severity::Info,
                format!("{} no es una pieza plana, así que no se genera un contorno DXF para cortarla con láser.", part.name),
                "Hazla de grosor uniforme (una lámina con contorno y agujeros), o córtala con sierra.",
                vec![part.id.clone()],
            ));
        }
    }

    for stock in plan_stock(graph, catalog).1 {
        if stock.length_mm <= 0.0 || stock.width_mm <= 0.0 {
            if !stock.too_big.is_empty() {
                out.push(finding(
                    "stock_size_unknown",
                    Severity::Info,
                    format!("{} no tiene una medida comercial en el catálogo, así que no se pudo comprobar que las piezas quepan ni calcular el corte.", stock.name),
                    "Compra el material a la medida que necesites y confirma el tamaño con el proveedor.",
                    stock.too_big.clone(),
                ));
            }
            continue;
        }
        for id in &stock.too_big {
            let name = graph.part(id).map_or(id.as_str(), |p| p.name.as_str());
            out.push(finding(
                "bigger_than_stock",
                Severity::Error,
                format!("{name} no cabe en una pieza de {} ({} × {} mm).", stock.name, stock.length_mm, stock.width_mm),
                "Hazla más pequeña o divídela en dos piezas.",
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
                    format!("{} y {} ocupan el mismo espacio (por {:.0} mm).", a.name, b.name, depth.max(1.0)),
                    "Mueve o acorta una de las dos para que solo se toquen.",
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
                format!("{} y {} están unidas pero quedan a {:.0} mm de distancia.", a.name, b.name, gap),
                "Muévelas para que sus caras se toquen, o quita la unión.",
                vec![a.id.clone(), b.id.clone()],
            ));
        }
    }

    if made.len() > 1 {
        for (part, material) in &made {
            if !material.has_process(Process::FdmPrint) && !graph.joints.iter().any(|j| j.a == part.id || j.b == part.id) {
                out.push(finding(
                    "not_joined",
                    Severity::Warning,
                    format!("Nada sujeta {} al resto.", part.name),
                    "Agrega una unión, o anota que está pensada para quedar suelta.",
                    vec![part.id.clone()],
                ));
            }
        }
    }

    out.extend(loose_groups(graph, catalog));

    if made.iter().any(|(_, m)| matches!(m.form, Form::Sheet | Form::Board)) {
        out.push(finding(
            "strength_not_calculated",
            Severity::Info,
            "No se calculó qué tanto aguanta. Nadie ha revisado cuánto peso puede sostener, cuánto se dobla ni si se puede volcar.".into(),
            "Cárgalo poco a poco la primera vez, y pregunta a alguien con experiencia antes de que sostenga personas o algo pesado.",
            Vec::new(),
        ));
    }
    out.extend(straight_curved_things(graph));
    out.sort_by_key(|f| f.severity);
    out.extend(crate::fasteners::layout(graph, catalog).findings);
    out.extend(through_walls(graph, catalog));
    out
}
