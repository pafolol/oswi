use crate::layout::CutItem;
use crate::{HardwareNeed, made_parts};
use oswi_catalog::{Catalog, Form};
use oswi_core::graph::Part;
use oswi_core::ProductGraph;
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct Step {
    pub id: String,
    pub phase: &'static str,
    pub title: String,
    pub details: Vec<String>,
    pub tools: Vec<String>,
    pub parts: Vec<String>,
    pub lit: Vec<String>,
    pub safety: Option<String>,
    pub done_when: String,
}

fn mm(v: f32) -> String {
    if v.fract() == 0.0 { format!("{v:.0}") } else { format!("{v:.1}") }
}

fn tools(list: &[&str]) -> Vec<String> {
    list.iter().map(|t| t.to_string()).collect()
}

fn hole_lines(part: &Part) -> Vec<String> {
    let Some(r) = &part.resolved else { return Vec::new() };
    r.holes
        .iter()
        .map(|h| {
            let measured: Vec<String> = (0..3)
                .filter(|&k| k != h.axis.index())
                .map(|k| {
                    let (offset, edge) = match k {
                        0 => (h.position[0] + r.size[0] / 2.0, "left"),
                        1 => (h.position[1], "bottom"),
                        _ => (h.position[2] + r.size[2] / 2.0, "back"),
                    };
                    format!("{} mm from the {edge} edge", mm(offset))
                })
                .collect();
            let depth = h.depth.map_or("all the way through".to_string(), |d| format!("{} mm deep", mm(d)));
            let purpose = if h.purpose.is_empty() { String::new() } else { format!(" ({})", h.purpose) };
            format!("{} mm hole, {depth}, centre {}{purpose}", mm(h.diameter), measured.join(" and "))
        })
        .collect()
}

pub fn steps(
    graph: &ProductGraph,
    catalog: &Catalog,
    cuts: &[CutItem],
    hardware: &[HardwareNeed],
    supplies: &[HardwareNeed],
) -> Vec<Step> {
    let made: Vec<_> = made_parts(graph, catalog).collect();
    if made.is_empty() {
        return Vec::new();
    }
    let all: Vec<String> = made.iter().map(|(p, _)| p.id.clone()).collect();
    let is_printed = |id: &str| made.iter().any(|(p, m)| p.id == id && m.form == Form::Filament);
    let wood: Vec<String> = all.iter().filter(|id| !is_printed(id)).cloned().collect();
    let mut out: Vec<Step> = Vec::new();
    let mut push = |phase, title: String, details: Vec<String>, tools: Vec<String>, parts: &[String], lit: &[String], safety: Option<&str>, done: &str| {
        let id = format!("{phase}-{}", out.len() + 1);
        out.push(Step {
            id,
            phase,
            title,
            details,
            tools,
            parts: parts.to_vec(),
            lit: lit.to_vec(),
            safety: safety.map(str::to_owned),
            done_when: done.into(),
        });
    };

    let mut shopping: Vec<String> = cuts
        .iter()
        .filter(|c| !is_printed(&c.parts[0]))
        .map(|c| format!("{} × piece {}: {} × {} × {} mm, {}", c.quantity, c.label, mm(c.length_mm), mm(c.width_mm), mm(c.thickness_mm), c.material_name))
        .collect();
    shopping.extend(hardware.iter().map(|h| format!("{} × {}", h.quantity, h.name)));
    shopping.extend(supplies.iter().map(|h| h.name.clone()));
    if !shopping.is_empty() {
        push("gather", "Get everything together".into(), shopping, Vec::new(), &all, &[], None, "Everything on the list is on your table.");
    }

    for cut in cuts.iter().filter(|c| !is_printed(&c.parts[0])) {
        let count = if cut.quantity > 1 { format!("{} pieces", cut.quantity) } else { "1 piece".into() };
        push(
            "cut",
            format!("Cut piece {}: {}", cut.label, cut.name),
            vec![
                format!("Cut {count} measuring {} × {} mm from {}.", mm(cut.length_mm), mm(cut.width_mm), cut.material_name),
                format!("Write “{}” on it with pencil.", cut.label),
                "No saw? Many hardware stores will cut sheets to your sizes.".into(),
            ],
            tools(&["Tape measure", "Pencil", "Square", "Saw"]),
            &cut.parts,
            &cut.parts,
            Some("Clamp the wood down and keep both hands behind the blade. Wear eye protection."),
            "Each piece measures within 1 mm of the size above.",
        );
    }

    for (part, material) in &made {
        if material.form == Form::Filament {
            let size = part.resolved.as_ref().map_or([0.0; 3], |r| r.size);
            push(
                "print",
                format!("3D print the {}", part.name),
                vec![
                    format!("Load {} and open the STL file for this part in your slicer.", material.name),
                    format!("The part measures {} × {} × {} mm, so your printer's bed has to be at least that big.", mm(size[0]), mm(size[1]), mm(size[2])),
                    "No printer? Send the STL to a print service or a makerspace.".into(),
                ],
                tools(&["3D printer", "Slicer software"]),
                std::slice::from_ref(&part.id),
                std::slice::from_ref(&part.id),
                Some("The nozzle and bed get hot enough to burn."),
                "The print is complete, with no layers split or lifted.",
            );
        }
    }

    for (part, material) in &made {
        let lines = hole_lines(part);
        if !lines.is_empty() && material.form != Form::Filament {
            push(
                "drill",
                format!("Drill the {}", part.name),
                lines,
                tools(&["Drill", "Drill bits", "Tape measure", "Pencil"]),
                std::slice::from_ref(&part.id),
                std::slice::from_ref(&part.id),
                Some("Put scrap wood underneath and wear eye protection."),
                "Every hole is where the list says.",
            );
        }
    }

    if !wood.is_empty() {
        push(
            "sand",
            "Sand the edges and faces".into(),
            vec!["Start with the coarser paper, then the finer one, until nothing catches your hand.".into(), "Wipe off the dust.".into()],
            tools(&["Sandpaper"]),
            &wood,
            &wood,
            Some("Wear a dust mask."),
            "Edges feel smooth.",
        );
    }

    let volume = |id: &str| {
        graph.part(id).and_then(|p| p.resolved.as_ref()).map_or(0.0, |r| r.size.iter().product::<f32>())
    };
    if graph.joints.len() > 1 {
        let mut dry = vec!["Hold all the pieces together in the order of the next steps, with no glue or screws.".to_string()];
        if !wood.is_empty() {
            dry.push("Check that you can still reach each screw. If a later part blocks a screw, put that screw in first.".into());
        }
        let loose: Vec<&str> = made
            .iter()
            .filter(|(p, _)| !graph.joints.iter().any(|j| j.a == p.id || j.b == p.id))
            .map(|(p, _)| p.name.as_str())
            .collect();
        if !loose.is_empty() {
            dry.push(format!("These are not fixed to anything, they slot or hinge into place: {}. Add them as you go.", loose.join(", ")));
        }
        dry.push("Take it apart again and keep the pieces in order.".into());
        push(
            "dry_run",
            "Do a dry run without glue".into(),
            dry,
            if wood.is_empty() { Vec::new() } else { tools(&["Clamps or a helper"]) },
            &all,
            &[],
            None,
            "Every piece fits without forcing it.",
        );
    }

    let mut placed: Vec<String> = Vec::new();
    let mut remaining: Vec<_> = graph.joints.iter().collect();
    while !remaining.is_empty() {
        let at = remaining.iter().position(|j| placed.contains(&j.a) != placed.contains(&j.b) || (placed.contains(&j.a) && placed.contains(&j.b)));
        let at = at.unwrap_or_else(|| {
            let start = (0..remaining.len())
                .max_by(|&i, &k| {
                    let size = |n: usize| volume(&remaining[n].a).max(volume(&remaining[n].b));
                    size(i).total_cmp(&size(k))
                })
                .unwrap_or(0);
            let base = if volume(&remaining[start].a) >= volume(&remaining[start].b) { &remaining[start].a } else { &remaining[start].b };
            placed.push(base.clone());
            start
        });
        let joint = remaining.remove(at);
        let (base, added) = if placed.contains(&joint.a) { (&joint.a, &joint.b) } else { (&joint.b, &joint.a) };
        let name = |id: &str| graph.part(id).map_or_else(|| id.to_owned(), |p| p.name.clone());
        let mut details = Vec::new();
        let plastic = is_printed(added) && is_printed(base);
        if joint.glue {
            details.push(if plastic {
                "Put a small drop of superglue where the two parts meet. Keep it away from anything that has to move.".to_string()
            } else {
                "Spread a thin line of wood glue where the two parts will touch.".to_string()
            });
        }
        let (fit, mut used) = if plastic {
            (format!("Fit the {} onto the {}.", name(added), name(base)), if joint.glue { tools(&["Superglue"]) } else { Vec::new() })
        } else {
            (format!("Hold the {} against the {} and check that the corner is square.", name(added), name(base)), tools(&["Square", "Clamps or a helper"]))
        };
        details.push(fit);
        if let Some(hardware) = joint.hardware.as_deref().and_then(|id| catalog.material(id)) {
            details.push(format!("Use {} × {}, spaced evenly along where the parts touch, away from the very ends.", joint.count, hardware.name));
            if hardware.id.starts_with("screw") || hardware.id == "confirmat-50" {
                details.push("Drill a thinner pilot hole first so the wood does not split.".into());
                details.push("Drive each screw from the side you will not see, through one part into the other.".into());
                used.extend(tools(&["Drill", "Screwdriver bit"]));
            } else if hardware.id == "dowel-8" {
                details.push("Before gluing, drill matching 8 mm holes in both parts, centred on the thinner one. Wrap tape on the bit so you stop before it breaks through.".into());
                details.push("A dowelling jig or dowel centre points make the two sets of holes line up.".into());
                used.extend(tools(&["Drill", "8 mm drill bit", "Dowelling jig or centre points"]));
            }
        }
        if !placed.contains(added) {
            placed.push(added.clone());
        }
        push(
            "assemble",
            format!("Attach the {} to the {}", name(added), name(base)),
            details,
            used,
            &placed,
            &[base.clone(), added.clone()],
            None,
            if plastic { "The parts are seated and anything meant to move still does." } else { "The joint does not wobble and the parts are square." },
        );
    }

    if supplies.iter().any(|s| s.material == "finish-poly") {
        push(
            "finish",
            "Protect the wood".into(),
            vec!["Brush on a thin coat, let it dry as the tin says, sand lightly and add a second coat.".into()],
            tools(&["Brush"]),
            &all,
            &wood,
            Some("Open a window while you work."),
            "The surface is dry and no longer tacky.",
        );
    }
    push(
        "check",
        "Check it before you use it".into(),
        vec![
            "Stand it where it will live and push gently from each side.".into(),
            "Tighten anything that wobbles and should not.".into(),
            "Add weight gradually. Its strength has not been calculated.".into(),
        ],
        Vec::new(),
        &all,
        &[],
        None,
        "It stands level and does not rock.",
    );
    out
}
