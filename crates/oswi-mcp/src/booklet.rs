use crate::{check_project, shopping_list};
use oswi_catalog::{Catalog, FastenerKind, Form, Shape};
use oswi_core::graph::{Part, Wire};
use oswi_core::{ProductGraph, Severity};
use oswi_fabrication::{Plan, Step, Workshop};
use serde::Serialize;
use serde_json::{Value, json};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum GuideStep {
    Gather { id: String },
    Make { id: String, parts: Vec<String> },
    Place { id: String, part: String },
    Install { id: String, part: String },
    Check { id: String },
    Wire { id: String, wire: String, power: bool },
    Program { id: String },
    Test { id: String },
    Fab { id: String },
}

fn category<'a>(graph: &ProductGraph, catalog: &'a Catalog, id: &str) -> Option<&'a str> {
    let part = graph.part(id)?;
    Some(catalog.get(part.catalog_id.as_deref()?)?.category.as_str())
}

/// The made part (a case, a plate, an arm) a component sits on or in: the nearest one within 10 mm of its base centre.
/// Used to keep the steps of one subassembly together instead of hopping between them by height.
fn mounted_on(graph: &ProductGraph, part: &Part) -> Option<usize> {
    let distance = |holder: &Part| {
        let r = holder.resolved.as_ref()?;
        let [x, y, z] = part.position;
        let outside = |v: f32, low: f32, high: f32| (low - v).max(v - high).max(0.0);
        let (dx, dy, dz) = (
            outside(x, r.position[0] - r.size[0] / 2.0, r.position[0] + r.size[0] / 2.0),
            outside(y, r.position[1], r.position[1] + r.size[1]),
            outside(z, r.position[2] - r.size[2] / 2.0, r.position[2] + r.size[2] / 2.0),
        );
        Some((dx * dx + dy * dy + dz * dz).sqrt())
    };
    graph
        .parts
        .iter()
        .enumerate()
        .filter(|(_, h)| h.solid.is_some() && h.id != part.id)
        .filter_map(|(i, h)| Some((i, distance(h)?)))
        .filter(|(_, d)| *d <= 10.0)
        .min_by(|a, b| a.1.total_cmp(&b.1))
        .map(|(i, _)| i)
}

fn electronic(graph: &ProductGraph, catalog: &Catalog) -> Vec<GuideStep> {
    let parts: Vec<&Part> = graph.parts.iter().filter(|p| p.solid.is_none() && p.bought.is_none()).collect();
    let powered = |w: &Wire| [&w.from.part, &w.to.part].iter().any(|id| category(graph, catalog, id) == Some("power_source"));
    let made: Vec<String> = parts.iter().filter(|p| p.custom.is_some()).map(|p| p.id.clone()).collect();
    let mut placed = parts.clone();
    let holder = |id: &str| graph.part(id).and_then(|p| mounted_on(graph, p)).unwrap_or(usize::MAX);
    // Parts on the same case or plate come one after another; inside a group, bottom to top.
    placed.sort_by(|a, b| {
        a.custom.is_none().cmp(&b.custom.is_none()).then(holder(&a.id).cmp(&holder(&b.id))).then(a.position[1].total_cmp(&b.position[1]))
    });
    let mut wires: Vec<&Wire> = graph.wires.iter().collect();
    wires.sort_by_key(|w| (powered(w), holder(&w.from.part)));

    let mut steps = vec![GuideStep::Gather { id: "gather".into() }];
    if !made.is_empty() {
        steps.push(GuideStep::Make { id: "make".into(), parts: made });
    }
    steps.extend(placed.iter().map(|p| GuideStep::Place { id: format!("place-{}", p.id), part: p.id.clone() }));
    if !wires.is_empty() {
        steps.push(GuideStep::Check { id: "check".into() });
    }
    steps.extend(wires.iter().map(|w| GuideStep::Wire { id: format!("wire-{}", w.id), wire: w.id.clone(), power: powered(w) }));
    if !graph.firmware.is_empty() {
        steps.push(GuideStep::Program { id: "program".into() });
    }
    steps.push(GuideStep::Test { id: "test".into() });
    steps
}

/// The single build order shared by the app and the printed booklet.
pub fn guide_order(graph: &ProductGraph, catalog: &Catalog, fabrication: &[Step]) -> Vec<GuideStep> {
    let mut order = made_order(graph, catalog, fabrication);
    let installs = graph.parts.iter().filter(|p| p.bought.is_some() && !p.is_owned()).map(|p| GuideStep::Install { id: format!("install-{}", p.id), part: p.id.clone() });
    let last_check = fabrication.iter().rfind(|s| s.phase == "check").map(|s| s.id.as_str());
    let end = order
        .iter()
        .position(|s| match s {
            GuideStep::Test { .. } => true,
            GuideStep::Fab { id } => Some(id.as_str()) == last_check,
            _ => false,
        })
        .unwrap_or(order.len());
    order.splice(end..end, installs);
    order
}

fn made_order(graph: &ProductGraph, catalog: &Catalog, fabrication: &[Step]) -> Vec<GuideStep> {
    let fab = |s: &Step| GuideStep::Fab { id: s.id.clone() };
    let has_electronics = !graph.wires.is_empty() || !graph.firmware.is_empty() || graph.parts.iter().any(|p| p.catalog_id.is_some());
    if fabrication.is_empty() && !has_electronics {
        return Vec::new();
    }
    if !fabrication.is_empty() && !has_electronics {
        return fabrication.iter().map(fab).collect();
    }
    let wired = electronic(graph, catalog);
    if fabrication.is_empty() {
        return wired;
    }
    let first = fabrication.iter().filter(|s| ["gather", "print", "cut", "drill", "sand", "dry_run"].contains(&s.phase)).map(fab);
    let mounting = fabrication.iter().filter(|s| s.phase == "assemble" && !s.closes).map(fab);
    let closing = fabrication.iter().filter(|s| (s.phase == "assemble" && s.closes) || s.phase == "finish").map(fab);
    let (gather, rest): (Vec<_>, Vec<_>) = wired.into_iter().partition(|s| matches!(s, GuideStep::Gather { .. }));
    let (last, middle): (Vec<_>, Vec<_>) = rest.into_iter().partition(|s| matches!(s, GuideStep::Test { .. }));
    gather.into_iter().chain(first).chain(mounting).chain(middle).chain(closing).chain(last).collect()
}

fn friendly(name: &str) -> String {
    let mut out = String::new();
    let mut depth = 0u32;
    for c in name.chars() {
        match c {
            '(' => depth += 1,
            ')' => depth = depth.saturating_sub(1),
            _ if depth == 0 => out.push(c),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn colour_name(color: &str) -> String {
    const PALETTE: [(&str, i32, i32, i32); 12] = [
        ("negro", 20, 20, 20),
        ("blanco", 240, 240, 240),
        ("gris", 130, 130, 130),
        ("rojo", 220, 45, 55),
        ("naranja", 240, 140, 30),
        ("amarillo", 235, 200, 30),
        ("verde", 30, 160, 90),
        ("turquesa", 20, 180, 170),
        ("azul", 40, 110, 230),
        ("morado", 135, 80, 220),
        ("rosa", 230, 80, 160),
        ("café", 130, 85, 45),
    ];
    let hex = color.trim_start_matches('#');
    let Some(n) = (hex.len() == 6).then(|| i32::from_str_radix(hex, 16).ok()).flatten() else { return color.to_string() };
    let (r, g, b) = (n >> 16, (n >> 8) & 255, n & 255);
    PALETTE.iter().min_by_key(|c| (c.1 - r).pow(2) + (c.2 - g).pow(2) + (c.3 - b).pow(2)).map_or_else(|| color.to_string(), |c| c.0.to_string())
}

fn hex_or_grey(color: &str) -> String {
    let hex = color.trim_start_matches('#');
    if hex.len() == 6 && hex.chars().all(|c| c.is_ascii_hexdigit()) { format!("#{hex}") } else { "#888888".into() }
}

fn number(v: f32) -> String {
    if (v - v.round()).abs() < 0.05 { format!("{v:.0}") } else { format!("{v:.1}") }
}

fn page(kind: &str, title: impl Into<String>, lines: Vec<String>) -> Value {
    json!({ "kind": kind, "title": title.into(), "lines": lines, "tools": [], "show": [], "lit": [], "fasteners": [], "marks": [] })
}

fn pages(graph: &ProductGraph, catalog: &Catalog, plan: Option<&Plan>) -> Vec<Value> {
    let fabrication = plan.map(|p| p.steps.as_slice()).unwrap_or_default();
    let order = guide_order(graph, catalog, fabrication);
    let name = |id: &str| graph.part(id).map_or_else(|| "pieza".to_string(), |p| friendly(&p.name));
    let everything: Vec<&str> = graph.parts.iter().map(|p| p.id.as_str()).collect();
    let errors: Vec<String> = check_project(graph, catalog).into_iter().filter(|f| f.severity == Severity::Error).map(|f| f.message).collect();
    let mut placed: Vec<String> = Vec::new();
    let mut out: Vec<Value> = Vec::new();
    let mut index = 0;
    while index < order.len() {
        let number_of = index + 1;
        let mut value = match &order[index] {
            GuideStep::Fab { id } => {
                let Some(s) = fabrication.iter().find(|s| &s.id == id) else {
                    index += 1;
                    continue;
                };
                json!({
                    "kind": s.phase, "title": s.title, "lines": s.details, "tools": s.tools, "show": s.parts, "lit": s.lit,
                    "safety": s.safety, "done": s.done_when, "marks": s.marks, "slide": s.slide,
                    "fasteners": if s.phase == "assemble" { json!(s.fasteners) } else { json!([]) },
                })
            }
            GuideStep::Gather { .. } => page("gather", "Reúne tus piezas electrónicas", graph.parts.iter().filter(|p| p.solid.is_none()).map(|p| friendly(&p.name)).collect()),
            GuideStep::Make { parts, .. } => {
                let lines = parts
                    .iter()
                    .filter_map(|id| {
                        let size = graph.part(id)?.custom.as_ref()?.size;
                        Some(format!("{}: {} × {} × {} mm", name(id), number(size[0]), number(size[1]), number(size[2])))
                    })
                    .collect();
                page("make", "Fabrica o consigue estas piezas", lines)
            }
            GuideStep::Place { part, .. } => {
                placed.push(part.clone());
                let mut value = page("place", format!("Coloca {} en su lugar", name(part)), vec!["Va donde está resaltada en la imagen. Con cinta o pegamento aguanta bien para una primera versión.".into()]);
                let inside: Vec<&str> = graph.parts.iter().filter(|p| p.solid.as_ref().is_some()).map(|p| p.id.as_str()).chain(placed.iter().map(String::as_str)).collect();
                value["show"] = json!(inside);
                value["lit"] = json!([part]);
                value
            }
            GuideStep::Install { part, .. } => {
                let note = graph.part(part).and_then(|p| p.bought.as_ref()).map(|b| b.install.clone()).unwrap_or_default();
                let mut value = page("install", format!("Agrega {}", name(part)), vec![note]);
                placed.push(part.clone());
                let shown: Vec<&str> = graph.parts.iter().filter(|p| p.solid.is_some() || p.is_owned()).map(|p| p.id.as_str()).chain(placed.iter().map(String::as_str)).collect();
                value["show"] = json!(shown);
                value["lit"] = json!([part]);
                value
            }
            GuideStep::Check { .. } if !errors.is_empty() => {
                let mut value = page("check", "Alto: arregla esto antes de cablear", errors.clone());
                value["safety"] = json!("Cablearlo así podría dañar piezas.");
                value
            }
            GuideStep::Check { .. } => page(
                "check",
                "Hora de conectar los cables",
                vec!["Conecta un cable a la vez y mantén todo apagado hasta el final.".into(), "Las reglas automáticas de cableado no encontraron problemas. Eso no es lo mismo que haberlo probado de verdad.".into()],
            ),
            GuideStep::Wire { .. } => {
                let mut rows = vec![json!(["Paso", "Desde", "Hasta", "Color del cable"])];
                let mut colours = Vec::new();
                while let Some(GuideStep::Wire { wire, power, .. }) = order.get(index) {
                    if let Some(w) = graph.wires.iter().find(|w| &w.id == wire) {
                        let colour = colour_name(&w.color);
                        let colour = if *power { format!("{colour} (alimentación)") } else { colour };
                        rows.push(json!([(index + 1).to_string(), format!("{}, pin {}", name(&w.from.part), w.from.pin), format!("{}, pin {}", name(&w.to.part), w.to.pin), colour]));
                        colours.push(hex_or_grey(&w.color));
                    }
                    index += 1;
                }
                index -= 1;
                let mut value = page("wiring", "Conecta los cables", vec!["Marca cada fila a medida que avances. Deja las baterías fuera hasta que estén todos los cables.".into()]);
                value["show"] = json!(everything);
                value["table"] = json!(rows);
                value["colours"] = json!(colours);
                value["widths"] = json!([14, 64, 64, 36]);
                value
            }
            GuideStep::Program { .. } => {
                let mut value = page(
                    "program",
                    "Dale su programa",
                    vec!["Conecta la placa a tu computadora con un cable USB, abre este paso en la guía de armado de OSWI y presiona Cargar.".into(), "El programa empieza a funcionar apenas se carga.".into()],
                );
                if graph.parts.iter().any(|p| category(graph, catalog, &p.id) == Some("power_source")) {
                    value["safety"] = json!("Saca las baterías antes de conectar el cable USB, para que nunca haya dos fuentes de alimentación en la placa a la vez.");
                }
                value
            }
            GuideStep::Test { .. } => {
                let mut lines = vec!["Revisa tus cables una vez más y luego dale energía. Si algo se calienta o huele raro, desconéctalo de inmediato.".to_string()];
                if !graph.requirements.is_empty() {
                    lines.push("Debería hacer esto:".into());
                    lines.extend(graph.requirements.iter().map(|r| format!("   [  ] {}", r.text)));
                }
                page("test", "Enciéndelo y pruébalo", lines)
            }
        };
        value["number"] = if index + 1 > number_of { json!(format!("{number_of}-{}", index + 1)) } else { json!(number_of.to_string()) };
        out.push(value);
        index += 1;
    }
    out
}

fn model_parts(graph: &ProductGraph, catalog: &Catalog) -> Vec<Value> {
    let mut solids = oswi_fabrication::job_parts(graph, catalog);
    graph
        .parts
        .iter()
        .filter_map(|p| {
            if let Some(i) = solids.iter().position(|s| s["id"] == p.id.as_str()) {
                return Some(json!({ "id": p.id, "name": p.name, "color": p.custom.as_ref().map(|g| &g.color), "solid": solids.swap_remove(i) }));
            }
            let component = p.catalog_id.as_deref().and_then(|id| catalog.get(id));
            let size = component
                .map(|c| c.dimensions_mm)
                .or_else(|| p.custom.as_ref().map(|g| g.size))?;
            let sling = p.custom.as_ref().is_some_and(|g| g.shape == Shape::Sling);
            let color = p.custom.as_ref().map(|g| g.color.clone()).or_else(|| component.and_then(|c| c.geometry.first()).map(|g| g.color.clone()));
            Some(json!({ "id": p.id, "name": p.name, "box": size, "sling": sling, "color": color, "position": p.position, "rotation": p.rotation }))
        })
        .collect()
}

fn hardware(catalog: &Catalog, plan: &Plan) -> Vec<Value> {
    let mut used: BTreeMap<&str, u32> = BTreeMap::new();
    for need in &plan.hardware {
        *used.entry(need.material.as_str()).or_default() += need.quantity;
    }
    used.into_iter()
        .filter_map(|(id, quantity)| {
            let material = catalog.material(id)?;
            let drill = material.drilling.as_ref()?;
            let length: f32 = id.rsplit('-').next().and_then(|n| n.parse().ok()).filter(|n| *n >= 12.0).or(material.length_mm)?;
            let (kind, note) = match drill.kind {
                FastenerKind::Screw => (
                    "screw",
                    format!(
                        "Agujero guía de {} mm. Agujero pasante en la primera pieza de {} mm.",
                        number(drill.hole_mm),
                        number(drill.clearance_mm.unwrap_or(drill.diameter_mm))
                    ),
                ),
                FastenerKind::Dowel => ("dowel", format!("Agujero de {} mm.", number(drill.hole_mm))),
                FastenerKind::Bolt => ("bolt", format!("Agujero de {} mm que atraviesa ambas piezas.", number(drill.hole_mm))),
            };
            Some(json!({
                "kind": kind, "name": material.name, "quantity": quantity, "length_mm": length,
                "diameter_mm": drill.diameter_mm, "head_mm": drill.countersink_mm.unwrap_or(drill.diameter_mm * 2.0), "note": note,
            }))
        })
        .collect()
}

/// A picture of the product as it stands, as PNG bytes.
pub async fn product_picture(graph: &ProductGraph, catalog: &Catalog, folder: &std::path::Path) -> anyhow::Result<Vec<u8>> {
    let job = json!({ "title": "Product", "footer": "", "parts": model_parts(graph, catalog) });
    // The architect looks again after each round; an unchanged product needs no new drawing.
    let key = oswi_fabrication::booklet_key(&job);
    let (png, seen) = (folder.join("picture.png"), folder.join("picture.key"));
    if tokio::fs::read_to_string(&seen).await.is_ok_and(|k| k == key)
        && let Ok(bytes) = tokio::fs::read(&png).await
    {
        return Ok(bytes);
    }
    let _ = tokio::fs::remove_file(&seen).await;
    let png = oswi_fabrication::picture(job, folder).await?;
    tokio::fs::write(&seen, &key).await?;
    Ok(tokio::fs::read(png).await?)
}

pub fn booklet_job(title: &str, graph: &ProductGraph, catalog: &Catalog, workshop: &Workshop, today: &str) -> Value {
    let plan = oswi_fabrication::uses_fabrication(graph).then(|| oswi_fabrication::plan(graph, catalog));
    let shop = shopping_list(graph, catalog);
    let mut findings = check_project(graph, catalog);
    findings.extend(workshop.check(graph, catalog));
    let dimensions: Vec<Value> = graph.parameters.iter().map(|p| json!([p.label, format!("{} mm", number(p.value))])).collect();
    let sizes = graph.parameters.iter().take(2).map(|p| format!("{} {} mm", p.label.to_lowercase(), number(p.value))).collect::<Vec<_>>().join(", ");
    let version = oswi_fabrication::fingerprint(graph, catalog);
    let footer = [title.to_string(), sizes, format!("diseño {}", &version[..8.min(version.len())]), format!("impreso el {today}")]
        .into_iter()
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("  |  ");

    let money = |low: f64, high: f64| if (high - low).abs() < 0.01 { format!("${low:.2}") } else { format!("${low:.2} a ${high:.2}") };
    let rows: Vec<Value> = shop
        .lines
        .iter()
        .map(|l| {
            let price = match (l.price_low, l.price_high) {
                (Some(low), Some(high)) => money(low * l.quantity as f64, high * l.quantity as f64),
                _ => "sin precio".into(),
            };
            let what = match &l.search {
                Some(search) => format!("{}. Busca en una tienda: {search}", l.name),
                None if l.material => format!("{}. {}", l.name, l.description),
                None => l.name.clone(),
            };
            json!([l.quantity.to_string(), what, price])
        })
        .collect();
    let total = format!("Total estimado: {}", money(shop.total_low, shop.total_high));
    let mut note = format!("Los precios son estimados en dólares estadounidenses, revisados el {}. No incluyen impuestos ni envío.", shop.prices_checked_on);
    if shop.parts_without_price > 0 {
        note.push_str(&format!(" {} artículo(s) no tienen precio y no están en el total.", shop.parts_without_price));
    }
    if let Some(budget) = shop.budget_usd {
        note.push_str(&if shop.total_high > budget {
            format!(" Esto podría pasarse de tu presupuesto de ${budget:.0}.")
        } else {
            format!(" Esto cabe en tu presupuesto de ${budget:.0}.")
        });
    }

    let mut limits = vec!["Nadie ha construido ni probado este diseño todavía.".to_string()];
    if oswi_fabrication::made_parts(graph, catalog).any(|(_, m)| m.form != Form::Filament) {
        limits.push("Nadie ha calculado cuánto aguanta. Antes de que alguien se siente, se pare o se cuelgue, cárgalo con más peso que el del usuario más pesado y revisa que no haya grietas, hundimientos ni riesgo de volcarse.".into());
    } else if plan.is_some() {
        limits.push("No se ha calculado su resistencia.".into());
    }
    if !graph.wires.is_empty() {
        limits.push("El cableado se revisó con reglas automáticas, no con hardware real.".into());
    }
    if graph.parts.iter().any(|p| p.catalog_id.as_deref().is_some_and(|id| id.contains("18650"))) {
        limits.push("Usa solo celdas 18650 con protección. Nunca las pongas en cortocircuito y cárgalas en un cargador adecuado.".into());
    }
    let missing = workshop.missing(plan.as_ref().map(|p| p.steps.as_slice()).unwrap_or_default());
    limits.extend(missing.iter().map(|m| format!("Compra o pide prestado: {}. {}", m.name.to_lowercase(), m.instead)));
    limits.extend(findings.iter().filter(|f| f.severity != Severity::Info).map(|f| format!("Sin resolver ({}): {}", if f.severity == Severity::Error { "problema" } else { "advertencia" }, f.message)));

    let steps = pages(graph, catalog, plan.as_ref());
    let total_steps = guide_order(graph, catalog, plan.as_ref().map(|p| p.steps.as_slice()).unwrap_or_default()).len();
    let cuts: Vec<Value> = plan
        .iter()
        .flat_map(|p| &p.cuts)
        .filter(|c| catalog.material(&c.material).is_some_and(|m| m.form != Form::Filament))
        .map(|c| json!([c.label, c.quantity.to_string(), c.name, format!("{} × {} × {}", number(c.length_mm), number(c.width_mm), number(c.thickness_mm)), c.material_name]))
        .collect();
    let labels: BTreeMap<&str, &str> = plan.iter().flat_map(|p| &p.cuts).flat_map(|c| c.parts.iter().map(move |id| (id.as_str(), c.label.as_str()))).collect();
    let hardware_names: BTreeMap<&str, &str> = plan.iter().flat_map(|p| &p.hardware).map(|h| (h.material.as_str(), h.name.as_str())).collect();
    json!({
        "title": title,
        "labels": labels,
        "hardware_names": hardware_names,
        "footer": footer,
        "parts": model_parts(graph, catalog),
        "dimensions": dimensions,
        "summary": [format!("{total_steps} pasos. {total}.")],
        "limits": limits,
        "hardware": plan.as_ref().map(|p| hardware(catalog, p)).unwrap_or_default(),
        "steps": steps,
        "shopping": { "rows": rows, "total": total, "note": note },
        "cuts": cuts,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parts_of_one_case_are_placed_one_after_another_and_every_step_stays() {
        use oswi_core::graph::Patch;
        let catalog = Catalog::builtin().unwrap();
        let mut graph = ProductGraph::default();
        let case = |x: &str| -> oswi_core::fabrication::Solid {
            serde_json::from_value(json!({ "shape": "box", "material": "plywood-birch-18", "size": ["200", "100", "200"], "position": [x, "0", "0"] })).unwrap()
        };
        for x in ["0", "1000"] {
            graph.apply(&catalog, Patch::AddSolid { name: "Caja".into(), solid: case(x) }).unwrap();
        }
        // Two components on each case, interleaved by height: low on A, low on B, high on A, high on B.
        for (x, y) in [(0.0, 10.0), (1000.0, 20.0), (0.0, 30.0), (1000.0, 40.0)] {
            graph.apply(&catalog, Patch::AddComponent { catalog_id: "led-5mm".into(), name: None, position: None }).unwrap();
            let id = graph.parts.last().unwrap().id.clone();
            graph.apply(&catalog, Patch::MovePart { part_id: id, position: [x, y, 0.0], rotation: None }).unwrap();
        }
        let leds: Vec<String> = graph.parts.iter().filter(|p| p.solid.is_none()).map(|p| p.id.clone()).collect();
        let order = guide_order(&graph, &catalog, &[]);
        let placed: Vec<&str> = order.iter().filter_map(|s| if let GuideStep::Place { part, .. } = s { Some(part.as_str()) } else { None }).collect();
        // Nothing is lost, and the two parts on the first case come before both on the second.
        assert_eq!(placed.len(), 4);
        assert_eq!(placed, [leds[0].as_str(), leds[2].as_str(), leds[1].as_str(), leds[3].as_str()]);
    }

    #[test]
    fn the_booklet_text_the_backend_writes_is_in_spanish() {
        let catalog = Catalog::builtin().unwrap();
        let workshop = Workshop::load(std::path::Path::new("/nonexistent/workshop.json"));
        let job = booklet_job("Robot", &ProductGraph::default(), &catalog, &workshop, "2026-01-01");
        assert!(job["summary"][0].as_str().unwrap().starts_with("0 pasos. Total estimado: $"));
        assert_eq!(job["limits"][0], "Nadie ha construido ni probado este diseño todavía.");
        assert!(job["footer"].as_str().unwrap().ends_with("impreso el 2026-01-01"));
    }

    #[tokio::test]
    async fn an_unchanged_product_is_not_drawn_again() {
        if oswi_fabrication::find_cad_python().is_none() {
            return;
        }
        let catalog = Catalog::builtin().unwrap();
        let mut graph = ProductGraph::default();
        graph.parts.push(Part {
            id: "p1".into(),
            name: "LED".into(),
            catalog_id: Some("led-5mm".into()),
            custom: None,
            position: [0.0; 3],
            rotation: [0.0; 3],
            solid: None,
            resolved: None,
            bought: None,
            model: None,
        });
        let folder = std::env::temp_dir().join(format!("oswi-picture-{}", std::process::id()));
        let first = product_picture(&graph, &catalog, &folder).await.unwrap();
        let started = std::time::Instant::now();
        assert_eq!(product_picture(&graph, &catalog, &folder).await.unwrap(), first);
        eprintln!("unchanged product drawn again in {:?}", started.elapsed());
        let key = std::fs::read_to_string(folder.join("picture.key")).unwrap();
        graph.parts[0].position = [10.0, 0.0, 0.0];
        assert!(!product_picture(&graph, &catalog, &folder).await.unwrap().is_empty());
        assert_ne!(std::fs::read_to_string(folder.join("picture.key")).unwrap(), key, "a changed product is drawn again");
        let _ = std::fs::remove_dir_all(folder);
    }

    #[tokio::test]
    async fn the_picture_of_a_small_product_is_a_png_with_six_views() {
        if oswi_fabrication::find_cad_python().is_none() {
            return;
        }
        let part = |id: &str, size: [f32; 3], position: [f32; 3], color: &str| json!({ "id": id, "name": id, "box": size, "color": color, "position": position, "rotation": [0, 0, 0] });
        let parts = vec![
            part("body", [300.0, 400.0, 120.0], [0.0, 0.0, 0.0], "#3b6ea5"),
            part("flap", [300.0, 20.0, 130.0], [0.0, 400.0, 0.0], "#2d557f"),
            part("strap-l", [20.0, 380.0, 12.0], [-100.0, 10.0, -66.0], "#222222"),
            part("strap-r", [20.0, 380.0, 12.0], [100.0, 10.0, -66.0], "#222222"),
        ];
        let folder = std::env::temp_dir().join(format!("oswi-picture-six-{}", std::process::id()));
        let png = oswi_fabrication::picture(json!({ "title": "Bag", "footer": "", "parts": parts }), &folder).await.unwrap();
        let bytes = std::fs::read(&png).unwrap();
        assert_eq!(&bytes[..8], b"\x89PNG\r\n\x1a\n");
        let width = u32::from_be_bytes(bytes[16..20].try_into().unwrap());
        assert!((1000..=2000).contains(&width), "width {width}");
        if let Some(keep) = std::env::var_os("OSWI_PICTURE_COPY") {
            std::fs::copy(&png, keep).unwrap();
        }
        let _ = std::fs::remove_dir_all(folder);
    }

    #[test]
    fn wire_colours_are_named_in_spanish() {
        assert_eq!(colour_name("#dc2d37"), "rojo");
        assert_eq!(colour_name("#141414"), "negro");
    }
}
