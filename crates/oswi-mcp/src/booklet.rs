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

fn electronic(graph: &ProductGraph, catalog: &Catalog) -> Vec<GuideStep> {
    let parts: Vec<&Part> = graph.parts.iter().filter(|p| p.solid.is_none() && p.bought.is_none()).collect();
    let powered = |w: &Wire| [&w.from.part, &w.to.part].iter().any(|id| category(graph, catalog, id) == Some("power_source"));
    let made: Vec<String> = parts.iter().filter(|p| p.custom.is_some()).map(|p| p.id.clone()).collect();
    let mut placed = parts.clone();
    placed.sort_by(|a, b| a.custom.is_none().cmp(&b.custom.is_none()).then(a.position[1].total_cmp(&b.position[1])));
    let mut wires: Vec<&Wire> = graph.wires.iter().collect();
    wires.sort_by_key(|w| powered(w));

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
        ("black", 20, 20, 20),
        ("white", 240, 240, 240),
        ("grey", 130, 130, 130),
        ("red", 220, 45, 55),
        ("orange", 240, 140, 30),
        ("yellow", 235, 200, 30),
        ("green", 30, 160, 90),
        ("teal", 20, 180, 170),
        ("blue", 40, 110, 230),
        ("purple", 135, 80, 220),
        ("pink", 230, 80, 160),
        ("brown", 130, 85, 45),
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
    let name = |id: &str| graph.part(id).map_or_else(|| "part".to_string(), |p| friendly(&p.name));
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
            GuideStep::Gather { .. } => page("gather", "Get your electronic parts together", graph.parts.iter().filter(|p| p.solid.is_none()).map(|p| friendly(&p.name)).collect()),
            GuideStep::Make { parts, .. } => {
                let lines = parts
                    .iter()
                    .filter_map(|id| {
                        let size = graph.part(id)?.custom.as_ref()?.size;
                        Some(format!("{}: {} × {} × {} mm", name(id), number(size[0]), number(size[1]), number(size[2])))
                    })
                    .collect();
                page("make", "Make or find these pieces", lines)
            }
            GuideStep::Place { part, .. } => {
                placed.push(part.clone());
                let mut value = page("place", format!("Put the {} in place", name(part)), vec!["It goes where it is highlighted in the picture. Tape or glue holds it well enough for a first build.".into()]);
                let inside: Vec<&str> = graph.parts.iter().filter(|p| p.solid.as_ref().is_some()).map(|p| p.id.as_str()).chain(placed.iter().map(String::as_str)).collect();
                value["show"] = json!(inside);
                value["lit"] = json!([part]);
                value
            }
            GuideStep::Install { part, .. } => {
                let note = graph.part(part).and_then(|p| p.bought.as_ref()).map(|b| b.install.clone()).unwrap_or_default();
                let mut value = page("install", format!("Add the {}", name(part)), vec![note]);
                placed.push(part.clone());
                let shown: Vec<&str> = graph.parts.iter().filter(|p| p.solid.is_some() || p.is_owned()).map(|p| p.id.as_str()).chain(placed.iter().map(String::as_str)).collect();
                value["show"] = json!(shown);
                value["lit"] = json!([part]);
                value
            }
            GuideStep::Check { .. } if !errors.is_empty() => {
                let mut value = page("check", "Stop: fix these before wiring", errors.clone());
                value["safety"] = json!("Wiring it like this could break parts.");
                value
            }
            GuideStep::Check { .. } => page(
                "check",
                "Time to connect the wires",
                vec!["Do one wire at a time and keep the power off until the very end.".into(), "The automatic wiring rules found no problems. That is not the same as having tested it for real.".into()],
            ),
            GuideStep::Wire { .. } => {
                let mut rows = vec![json!(["Step", "From", "To", "Wire colour"])];
                let mut colours = Vec::new();
                while let Some(GuideStep::Wire { wire, power, .. }) = order.get(index) {
                    if let Some(w) = graph.wires.iter().find(|w| &w.id == wire) {
                        let colour = colour_name(&w.color);
                        let colour = if *power { format!("{colour} (power)") } else { colour };
                        rows.push(json!([(index + 1).to_string(), format!("{}, pin {}", name(&w.from.part), w.from.pin), format!("{}, pin {}", name(&w.to.part), w.to.pin), colour]));
                        colours.push(hex_or_grey(&w.color));
                    }
                    index += 1;
                }
                index -= 1;
                let mut value = page("wiring", "Connect the wires", vec!["Tick off each row as you go. Leave the batteries out until every wire is on.".into()]);
                value["show"] = json!(everything);
                value["table"] = json!(rows);
                value["colours"] = json!(colours);
                value["widths"] = json!([14, 64, 64, 36]);
                value
            }
            GuideStep::Program { .. } => {
                let mut value = page(
                    "program",
                    "Give it its program",
                    vec!["Plug the board into your computer with a USB cable, open this step in the OSWI build guide and press Upload.".into(), "The program starts running as soon as it is uploaded.".into()],
                );
                if graph.parts.iter().any(|p| category(graph, catalog, &p.id) == Some("power_source")) {
                    value["safety"] = json!("Take the batteries out before you plug in the USB cable, so two power supplies never feed the board at once.");
                }
                value
            }
            GuideStep::Test { .. } => {
                let mut lines = vec!["Check your wires once more, then add power. If anything gets hot or smells odd, unplug it straight away.".to_string()];
                if !graph.requirements.is_empty() {
                    lines.push("It should do this:".into());
                    lines.extend(graph.requirements.iter().map(|r| format!("   [  ] {}", r.text)));
                }
                page("test", "Switch it on and try it", lines)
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
                        "Pilot hole {} mm. Hole through the first piece {} mm.",
                        number(drill.hole_mm),
                        number(drill.clearance_mm.unwrap_or(drill.diameter_mm))
                    ),
                ),
                FastenerKind::Dowel => ("dowel", format!("Hole {} mm.", number(drill.hole_mm))),
                FastenerKind::Bolt => ("bolt", format!("Hole {} mm through both pieces.", number(drill.hole_mm))),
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
    let png = oswi_fabrication::picture(job, folder).await?;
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
    let footer = [title.to_string(), sizes, format!("design {}", &version[..8.min(version.len())]), format!("printed {today}")]
        .into_iter()
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("  |  ");

    let money = |low: f64, high: f64| if (high - low).abs() < 0.01 { format!("${low:.2}") } else { format!("${low:.2} to ${high:.2}") };
    let rows: Vec<Value> = shop
        .lines
        .iter()
        .map(|l| {
            let price = match (l.price_low, l.price_high) {
                (Some(low), Some(high)) => money(low * l.quantity as f64, high * l.quantity as f64),
                _ => "no price".into(),
            };
            let what = match &l.search {
                Some(search) => format!("{}. Search a store for: {search}", l.name),
                None if l.material => format!("{}. {}", l.name, l.description),
                None => l.name.clone(),
            };
            json!([l.quantity.to_string(), what, price])
        })
        .collect();
    let total = format!("Estimated total: {}", money(shop.total_low, shop.total_high));
    let mut note = format!("Prices are estimates in US dollars, checked on {}. Tax and shipping not included.", shop.prices_checked_on);
    if shop.parts_without_price > 0 {
        note.push_str(&format!(" {} item(s) have no price and are not in the total.", shop.parts_without_price));
    }
    if let Some(budget) = shop.budget_usd {
        note.push_str(&if shop.total_high > budget {
            format!(" This can go over your budget of ${budget:.0}.")
        } else {
            format!(" This fits your budget of ${budget:.0}.")
        });
    }

    let mut limits = vec!["Nobody has built or tested this design yet.".to_string()];
    if oswi_fabrication::made_parts(graph, catalog).any(|(_, m)| m.form != Form::Filament) {
        limits.push("Nobody has calculated how much it holds. Before anyone sits, stands or hangs on it, load it with more weight than the heaviest user and check for cracks, sagging or tipping.".into());
    } else if plan.is_some() {
        limits.push("Its strength has not been calculated.".into());
    }
    if !graph.wires.is_empty() {
        limits.push("The wiring was checked by automatic rules, not on real hardware.".into());
    }
    if graph.parts.iter().any(|p| p.catalog_id.as_deref().is_some_and(|id| id.contains("18650"))) {
        limits.push("Use protected 18650 cells only. Never short them, and charge them in a proper charger.".into());
    }
    let missing = workshop.missing(plan.as_ref().map(|p| p.steps.as_slice()).unwrap_or_default());
    limits.extend(missing.iter().map(|m| format!("Buy or borrow: {}. {}", m.name.to_lowercase(), m.instead)));
    limits.extend(findings.iter().filter(|f| f.severity != Severity::Info).map(|f| format!("Unfixed {}: {}", if f.severity == Severity::Error { "problem" } else { "warning" }, f.message)));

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
        "summary": [format!("{total_steps} steps. {total}.")],
        "limits": limits,
        "hardware": plan.as_ref().map(|p| hardware(catalog, p)).unwrap_or_default(),
        "steps": steps,
        "shopping": { "rows": rows, "total": total, "note": note },
        "cuts": cuts,
    })
}
