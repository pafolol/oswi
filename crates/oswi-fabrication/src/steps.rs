use crate::checks::bounds;
use crate::fasteners::{self, Box3, Fastener};
use crate::layout::CutItem;
use crate::{HardwareNeed, made_parts};
use oswi_catalog::{Catalog, FastenerKind, Form};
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
    pub fasteners: Vec<Fastener>,
    pub focus: Option<Box3>,
    pub flipped: bool,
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

const EDGES: [[&str; 2]; 3] = [["left", "right"], ["bottom", "top"], ["back", "front"]];

fn from_edges(part: &Part, point: [f32; 3], face_axis: usize) -> String {
    let Some((low, high)) = bounds(part) else { return String::new() };
    (0..3)
        .filter(|&k| k != face_axis)
        .map(|k| {
            let (a, b) = (point[k] - low[k], high[k] - point[k]);
            if (a - b).abs() < 1.0 {
                format!("halfway between the {} and {}", EDGES[k][0], EDGES[k][1])
            } else {
                let side = usize::from(b < a);
                format!("{} mm from the {}", mm(a.min(b).round()), EDGES[k][side])
            }
        })
        .collect::<Vec<_>>()
        .join(", ")
}

fn axis_of(f: &Fastener) -> usize {
    (0..3).find(|&k| f.direction[k] != 0.0).unwrap_or(1)
}

fn face(f: &Fastener, entry_side: bool) -> &'static str {
    let k = axis_of(f);
    EDGES[k][usize::from((f.direction[k] > 0.0) != entry_side)]
}

fn dowel_holes(face: &str, bit: f32, depth: f32) -> String {
    format!("On the {face} face, drill dowel holes {} mm wide and {} mm deep (wrap tape on the bit to mark the depth)", mm(bit), mm((depth + 1.0).round()))
}

fn drill_lines(graph: &ProductGraph, catalog: &Catalog, part: &Part, all: &[Fastener]) -> (Vec<String>, Vec<Fastener>) {
    let mut groups: Vec<(String, Vec<String>)> = Vec::new();
    let mut used = Vec::new();
    for f in all {
        let Some(drill) = catalog.material(&f.hardware).and_then(|m| m.drilling.as_ref()) else { continue };
        let heading = match f.kind {
            FastenerKind::Screw if f.through == part.id => {
                let bit = drill.clearance_mm.unwrap_or(drill.diameter_mm);
                let sink = drill.countersink_mm.map_or(String::new(), |c| format!(", then widen the top of each to {} mm so the screw head sits flush", mm(c)));
                format!("On the {} face, drill straight through with a {} mm bit{sink}", face(f, true), mm(bit))
            }
            FastenerKind::Dowel if f.through == part.id => {
                dowel_holes(face(f, false), drill.hole_mm, f.depth_through)
            }
            FastenerKind::Dowel if f.into == part.id => {
                dowel_holes(face(f, true), drill.hole_mm, f.depth_into)
            }
            _ => continue,
        };
        let other = if f.through == part.id { &f.into } else { &f.through };
        let other = graph.part(other).map_or(String::new(), |p| format!(" (for the {})", p.name));
        let spot = format!("{}{other}", from_edges(part, f.meeting_point(), axis_of(f)));
        used.push(f.clone());
        match groups.iter_mut().find(|g| g.0 == heading) {
            Some(g) => g.1.push(spot),
            None => groups.push((heading, vec![spot])),
        }
    }
    let lines = groups
        .into_iter()
        .flat_map(|(heading, spots)| std::iter::once(format!("{heading}:")).chain(spots.into_iter().enumerate().map(|(i, s)| format!("   {}. {s}", i + 1))))
        .collect();
    (lines, used)
}

fn seat(base: &Part, added: &Part) -> Option<String> {
    let ((bl, bh), (al, ah)) = (bounds(base)?, bounds(added)?);
    for (case, inner, (low, high), (il, ih)) in [(base, added, (bl, bh), (al, ah)), (added, base, (al, ah), (bl, bh))] {
        if case.resolved.as_ref()?.wall.is_some() && (0..3).all(|k| il[k] > low[k] - 1.0 && ih[k] < high[k] + 1.0) {
            return Some(format!(
                "Put the {} on the floor inside the {}, {} mm from its left side and {} mm from its back.",
                inner.name,
                case.name,
                mm((il[0] - low[0]).round()),
                mm((il[2] - low[2]).round())
            ));
        }
    }
    let touch = fasteners::contact(base, added)?;
    let spots: Vec<String> = (0..3)
        .filter(|&k| k != touch.axis && ah[k] - al[k] < bh[k] - bl[k] - 1.0)
        .map(|k| {
            let (a, b) = (al[k] - bl[k], bh[k] - ah[k]);
            if (a - b).abs() < 1.0 {
                format!("centred between its {} and {}", EDGES[k][0], EDGES[k][1])
            } else {
                let side = usize::from(b < a);
                match a.min(b).round() {
                    gap if gap.abs() < 1.0 => format!("flush with its {} side", EDGES[k][side]),
                    gap if gap > 0.0 => format!("{} mm in from its {} side", mm(gap), EDGES[k][side]),
                    gap => format!("sticking out {} mm past its {} side", mm(-gap), EDGES[k][side]),
                }
            }
        })
        .collect();
    (!spots.is_empty()).then(|| format!("Position the {} on the {}: {}.", added.name, base.name, spots.join(", ")))
}

fn around(fasteners: &[Fastener]) -> Option<Box3> {
    let mut points = fasteners.iter().flat_map(|f| [f.start, f.end()]);
    let first = points.next()?;
    Some(points.fold((first, first), |(low, high), p| (std::array::from_fn(|k| low[k].min(p[k])), std::array::from_fn(|k| high[k].max(p[k])))))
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
            fasteners: Vec::new(),
            focus: None,
            flipped: false,
        });
    };
    let hardware_layout = fasteners::layout(graph, catalog).fasteners;
    let upside_down = fasteners::upside_down(graph, catalog);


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
                format!("Write “{}” on it with pencil, and mark which side is top and which is front. The drilling measurements use those names.", cut.label),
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

    let mut drilled: Vec<(String, Vec<Fastener>)> = Vec::new();
    for (part, material) in &made {
        if material.form == Form::Filament {
            continue;
        }
        let mut lines = hole_lines(part);
        let (more, used) = drill_lines(graph, catalog, part, &hardware_layout);
        lines.extend(more);
        if !lines.is_empty() {
            let title = format!("Drill the {}", part.name);
            drilled.push((title.clone(), used));
            push(
                "drill",
                title,
                lines,
                tools(&["Drill", "Drill bits", "Countersink bit", "Tape measure", "Pencil"]),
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

    let top = fasteners::base_part(graph, catalog).and_then(|id| graph.part(&id));
    let top_name = top.map(|p| p.name.clone());
    let on_top = |id: &str| match (top.and_then(bounds), graph.part(id).and_then(bounds)) {
        (Some((_, high)), Some((low, _))) => low[1] >= high[1] - 1.0,
        _ => false,
    };
    let mut flipped = false;
    let mut turned: Vec<String> = Vec::new();
    let mut placed: Vec<String> = Vec::new();
    let mut assembled: Vec<(String, Vec<Fastener>)> = Vec::new();
    for (index, (joint, base, added)) in fasteners::order(graph, catalog, &hardware_layout).into_iter().enumerate() {
        let (Some(base_part), Some(added_part)) = (graph.part(&base), graph.part(&added)) else { continue };
        let here: Vec<Fastener> = hardware_layout.iter().filter(|f| f.joint == joint.id).cloned().collect();
        let plastic = is_printed(&added) && is_printed(&base);
        let mut details = Vec::new();
        let mut used: Vec<String> = Vec::new();
        let flip = upside_down && !on_top(&base) && !on_top(&added);
        if let Some(top) = top_name.as_deref().filter(|_| upside_down) {
            if flip && !flipped {
                details.push(format!("Turn the work over: lay the {top} top side down on a blanket and build on its underside. The 3D view shows it that way."));
            } else if !flip && flipped {
                details.push("Turn the work the right way up for this part. Get a helper, it is awkward to lift.".into());
            } else if !flip && index == 0 {
                details.push(format!("This part goes on top of the {top}. Rest the {top} across two chairs, right way up, so you can reach underneath it."));
            }
        }
        flipped = flip;
        if flip {
            turned.push(format!("Attach the {} to the {}", added_part.name, base_part.name));
        }
        if let Some(line) = seat(base_part, added_part) {
            details.push(line);
        } else {
            details.push(format!("Fit the {} onto the {}.", added_part.name, base_part.name));
        }
        let hardware = joint.hardware.as_deref().and_then(|id| catalog.material(id));
        let glue = if plastic { "superglue" } else { "wood glue" };
        match (hardware, here.first()) {
            (Some(hardware), Some(first)) => {
                let drill = hardware.drilling.as_ref();
                let through = graph.part(&first.through).map_or("", |p| p.name.as_str());
                let into = graph.part(&first.into).map_or("", |p| p.name.as_str());
                let n = here.len();
                match first.kind {
                    FastenerKind::Dowel => {
                        details.push(format!("Put a drop of {glue} in each dowel hole and tap {n} dowels into the {into}. They should stick out about {} mm.", mm(first.depth_through.round())));
                        if joint.glue {
                            details.push(format!("Spread a thin line of {glue} where the two parts will touch."));
                        }
                        details.push(format!("Line the holes in the {through} up with the dowels and push the parts together until there is no gap."));
                        details.push("Clamp them, check the corner with a square, and wipe off any squeezed-out glue.".into());
                        used.extend(tools(&["Mallet", "Clamps or a helper", "Square", "Damp cloth"]));
                    }
                    FastenerKind::Screw => {
                        let pilot = drill.map_or(3.0, |d| d.hole_mm);
                        if joint.glue {
                            details.push(format!("Spread a thin line of {glue} where the two parts will touch."));
                        }
                        details.push("Clamp the parts in that position and check the corner with a square.".into());
                        details.push(format!(
                            "Put a {} mm bit through each of the {n} holes in the {through} and drill {} mm into the {into}. This stops the wood splitting.",
                            mm(pilot),
                            mm((first.depth_into + 1.0).round())
                        ));
                        details.push(format!(
                            "Drive the {n} screws ({}) in through the {} face of the {through}, into the {into}. Stop when each head is flush; any tighter strips the hole.",
                            hardware.name.to_lowercase(),
                            face(first, true)
                        ));
                        for (i, f) in here.iter().enumerate() {
                            if let Some(part) = graph.part(&f.through) {
                                details.push(format!("Screw {}: {}.", i + 1, from_edges(part, f.start, axis_of(f))));
                            }
                        }
                        used.extend(tools(&["Drill", "Screwdriver bit", "Clamps or a helper", "Square"]));
                    }
                }
            }
            (hardware, _) => {
                if joint.glue {
                    details.push(if plastic {
                        "Put a small drop of superglue where the two parts meet. Keep it away from anything that has to move.".to_string()
                    } else {
                        "Spread a thin line of wood glue where the two parts will touch.".to_string()
                    });
                    used.extend(tools(&[if plastic { "Superglue" } else { "Clamps or a helper" }]));
                }
                if let Some(hardware) = hardware {
                    details.push(format!("Fix them with {} × {}, placed where the two parts meet.", joint.count, hardware.name.to_lowercase()));
                    used.extend(tools(&["Drill", "Screwdriver bit"]));
                }
            }
        }
        for id in [&base, &added] {
            if !placed.contains(id) {
                placed.push(id.clone());
            }
        }
        let title = format!("Attach the {} to the {}", added_part.name, base_part.name);
        assembled.push((title.clone(), here));
        push(
            "assemble",
            title,
            details,
            used,
            &placed,
            &[base.clone(), added.clone()],
            None,
            if plastic { "The parts are seated and anything meant to move still does." } else { "No gap between the parts, and the corner is square." },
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
    for step in &mut out {
        let found = match step.phase {
            "drill" => drilled.iter().find(|d| d.0 == step.title),
            "assemble" => assembled.iter().find(|d| d.0 == step.title),
            _ => None,
        };
        if let Some((_, fasteners)) = found {
            step.focus = if step.phase == "assemble" { around(fasteners) } else { None };
            step.fasteners = fasteners.clone();
        }
        step.flipped = step.phase == "assemble" && turned.contains(&step.title);
    }
    out
}
