use crate::assembly::{self, Join};
use crate::checks::bounds;
use crate::fasteners::{self, Box3, Fastener};
use crate::layout::CutItem;
use crate::{HardwareNeed, made_parts};
use oswi_catalog::{Family, Catalog, FastenerKind, Form};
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
    pub closes: bool,
    pub marks: Vec<Mark>,
    pub slide: Option<[f32; 3]>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Measure {
    pub from: [f32; 3],
    pub mm: f32,
    pub edge: &'static str,
}

#[derive(Debug, Clone, Serialize)]
pub struct Mark {
    pub number: u32,
    pub part: String,
    pub at: [f32; 3],
    pub bit_mm: f32,
    pub depth_mm: Option<f32>,
    pub measures: Vec<Measure>,
}

fn tenth(v: f32) -> f32 {
    (v * 10.0).round() / 10.0
}

fn measures(part: &Part, point: [f32; 3], face_axis: usize) -> Vec<Measure> {
    let Some((low, high)) = bounds(part) else { return Vec::new() };
    (0..3)
        .filter(|&k| k != face_axis)
        .map(|k| {
            let (a, b) = (point[k] - low[k], high[k] - point[k]);
            let side = usize::from(b < a - 0.5);
            let mut from = point;
            from[k] = if side == 0 { low[k] } else { high[k] };
            Measure { from, mm: tenth(if side == 0 { a } else { b }), edge: EDGES[k][side] }
        })
        .collect()
}

fn mm(v: f32) -> String {
    if v.fract() == 0.0 { format!("{v:.0}") } else { format!("{v:.1}") }
}

fn tools(list: &[&str]) -> Vec<String> {
    list.iter().map(|t| t.to_string()).collect()
}

fn drill_tools(diameters: &[f32], countersunk: bool) -> Vec<String> {
    let mut sizes = diameters.to_vec();
    sizes.sort_by(f32::total_cmp);
    sizes.dedup();
    let mut list = vec!["Drill".to_string()];
    list.extend(sizes.iter().map(|d| format!("{} mm {}", mm(*d), if *d >= 25.0 { "hole saw" } else { "drill bit" })));
    if countersunk {
        list.push("Countersink bit".into());
    }
    list.extend(tools(&["Tape measure", "Pencil"]));
    list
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
    measures(part, point, face_axis)
        .iter()
        .map(|m| format!("{} mm from the {}", mm(m.mm), m.edge))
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

fn drill_lines(graph: &ProductGraph, catalog: &Catalog, part: &Part, all: &[Fastener]) -> (Vec<String>, Vec<Fastener>, Vec<Mark>) {
    let mut groups: Vec<(String, Vec<(String, Mark)>)> = Vec::new();
    let mut used = Vec::new();
    for f in all {
        let Some(drill) = catalog.material(&f.hardware).and_then(|m| m.drilling.as_ref()) else { continue };
        let heading = match f.kind {
            FastenerKind::Bolt if f.through == part.id || f.into == part.id => {
                let side = face(f, f.through == part.id);
                format!("On the {side} face, drill straight through with a {} mm bit", mm(drill.hole_mm))
            }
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
        let at = f.meeting_point();
        let through = f.kind == FastenerKind::Bolt || f.kind == FastenerKind::Screw;
        let at = if through && f.through == part.id { f.start } else { at };
        let mark = Mark {
            number: 0,
            part: part.id.clone(),
            at,
            bit_mm: if through { drill.clearance_mm.unwrap_or(drill.diameter_mm) } else { drill.hole_mm },
            depth_mm: (!through).then(|| (if f.through == part.id { f.depth_through } else { f.depth_into } + 1.0).round()),
            measures: measures(part, at, axis_of(f)),
        };
        let spot = (format!("{}{other}", from_edges(part, at, axis_of(f))), mark);
        used.push(f.clone());
        match groups.iter_mut().find(|g| g.0 == heading) {
            Some(g) => g.1.push(spot),
            None => groups.push((heading, vec![spot])),
        }
    }
    let mut lines = Vec::new();
    let mut marks: Vec<Mark> = Vec::new();
    for (heading, spots) in groups {
        lines.push(format!("{heading}:"));
        for (text, mut mark) in spots {
            mark.number = marks.len() as u32 + 1;
            lines.push(format!("   Hole {}: {text}", mark.number));
            marks.push(mark);
        }
    }
    (lines, used, marks)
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

fn group_name(graph: &ProductGraph, ids: &[String]) -> String {
    let mut parts: Vec<&Part> = ids.iter().filter_map(|id| graph.part(id)).collect();
    parts.sort_by(|a, b| {
        let size = |p: &Part| p.resolved.as_ref().map_or(0.0, |r| r.size.iter().product::<f32>());
        size(b).total_cmp(&size(a))
    });
    match parts.as_slice() {
        [] => String::new(),
        [one] => one.name.clone(),
        [a, b] => format!("{} and {}", a.name, b.name),
        [a, b, c] => format!("{}, {} and {}", a.name, b.name, c.name),
        [a, rest @ ..] => format!("{} section ({} pieces)", a.name, rest.len() + 1),
    }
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
    let family = |id: &str| made.iter().find(|(p, _)| p.id == id).map(|(_, m)| m.family);
    let wood: Vec<String> = all.iter().filter(|id| !is_printed(id) && family(id) == Some(Family::Wood)).cloned().collect();
    let sewn_only = made.iter().all(|(_, m)| m.family == Family::Textile);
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
            closes: false,
            marks: Vec::new(),
            slide: None,
        });
    };
    let hardware_layout = fasteners::layout(graph, catalog).fasteners;


    let mut shopping: Vec<String> = cuts
        .iter()
        .filter(|c| !is_printed(&c.parts[0]))
        .map(|c| format!("{} × piece {}: {} × {} × {} mm, {}", c.quantity, c.label, mm(c.length_mm), mm(c.width_mm), mm(c.thickness_mm), c.material_name))
        .collect();
    shopping.extend(hardware.iter().map(|h| format!("{} × {}", h.quantity, h.name)));
    shopping.extend(supplies.iter().map(|h| h.name.clone()));
    shopping.extend(graph.parts.iter().filter(|p| p.bought.is_some() && !p.is_owned()).map(|p| p.name.clone()));
    if !shopping.is_empty() {
        push("gather", "Get everything together".into(), shopping, Vec::new(), &all, &[], None, "Everything on the list is on your table.");
    }

    for cut in cuts.iter().filter(|c| !is_printed(&c.parts[0])) {
        let count = if cut.quantity > 1 { format!("{} pieces", cut.quantity) } else { "1 piece".into() };
        let Some(material) = catalog.material(&cut.material) else { continue };
        let long = material.form == Form::Board;
        let size = if long {
            format!("{count} {} mm long from {}.", mm(cut.length_mm), cut.material_name)
        } else {
            format!("{count} measuring {} × {} mm from {}.", mm(cut.length_mm), mm(cut.width_mm), cut.material_name)
        };
        let label = &cut.label;
        let (details, used, safety, done): (Vec<String>, &[&str], &str, &str) = match material.family {
            Family::Wood => (
                vec![
                    format!("Cut {count} measuring {} × {} mm from {}.", mm(cut.length_mm), mm(cut.width_mm), cut.material_name),
                    format!("Write “{label}” on it with pencil, and mark which side is top and which is front. The drilling measurements use those names."),
                    "No saw? Many hardware stores will cut sheets to your sizes.".into(),
                ],
                &["Tape measure", "Pencil", "Square", "Saw"],
                "Clamp the wood down and keep both hands behind the blade. Wear eye protection.",
                "Each piece measures within 1 mm of the size above.",
            ),
            Family::Metal => (
                vec![
                    format!("Cut {size}"),
                    "File the cut edges until nothing catches your finger.".into(),
                    format!("Write “{label}” on it with a marker, and mark which side is top and which is front."),
                    "No hacksaw? A metal supplier can cut it to length for you.".into(),
                ],
                &["Tape measure", "Marker", "Square", "Hacksaw", "Metal file"],
                "Clamp the metal down. Cut edges are sharp, so wear gloves and eye protection.",
                "Each piece measures within 1 mm of the size above, with smooth edges.",
            ),
            Family::Textile if long => (
                vec![
                    format!("Cut {size}"),
                    "Wrap tape around the spot before cutting so the end doesn't unravel.".into(),
                    format!("Tie a tag marked “{label}” to it."),
                ],
                &["Tape measure", "Fabric scissors", "Tape"],
                "Cut away from your hands.",
                "Each length matches the size above and the ends aren't fraying.",
            ),
            Family::Textile => (
                vec![
                    format!("Draw {size} This is the finished size."),
                    "Draw a second line 3 cm outside the first one all around, for the hem, and cut along the outer line.".into(),
                    format!("Pin a paper label marked “{label}” to it."),
                ],
                &["Tape measure", "Chalk", "Fabric scissors", "Pins"],
                "Keep your other hand clear of the scissors.",
                "Each piece is the finished size plus 3 cm on every side.",
            ),
            Family::Plastic => (
                vec![
                    format!("Cut {size}"),
                    "Leave the protective film on while you work. Saw slowly with a fine blade so it doesn't crack.".into(),
                    format!("Write “{label}” on the film."),
                ],
                &["Tape measure", "Marker", "Square", "Saw"],
                "Clamp it flat on both sides of the cut and wear eye protection.",
                "Each piece measures within 1 mm of the size above, with no cracks.",
            ),
        };
        push("cut", format!("Cut piece {label}: {}", cut.name), details, tools(used), &cut.parts, &cut.parts, Some(safety), done);
    }

    for (part, material) in &made {
        if material.family == Family::Textile && material.form == Form::Sheet {
            push(
                "sew",
                format!("Hem the {}", part.name),
                vec![
                    "On each edge, fold 1.5 cm to the back, then fold 1.5 cm again so the raw edge is hidden.".into(),
                    "Pin it, then sew along the inner fold. Go over each corner twice.".into(),
                ],
                tools(&["Sewing machine or needle", "Pins"]),
                std::slice::from_ref(&part.id),
                std::slice::from_ref(&part.id),
                Some("Take each pin out before the needle reaches it."),
                "All edges are folded in and the stitching has no gaps.",
            );
        }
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

    let mut drilled: Vec<(String, Vec<Fastener>, Vec<Mark>)> = Vec::new();
    for (part, material) in &made {
        if material.form == Form::Filament || material.family == Family::Textile {
            continue;
        }
        let mut lines = hole_lines(part);
        let (more, used, marks) = drill_lines(graph, catalog, part, &hardware_layout);
        lines.extend(more);
        let drilled_holes: Vec<f32> = part.resolved.iter().flat_map(|r| &r.holes).map(|h| h.diameter).chain(marks.iter().map(|m| m.bit_mm)).collect();
        let countersunk = used.iter().any(|f| {
            f.kind == FastenerKind::Screw && f.through == part.id && catalog.material(&f.hardware).and_then(|m| m.drilling.as_ref()).is_some_and(|d| d.countersink_mm.is_some())
        });
        if !lines.is_empty() {
            let title = format!("Drill the {}", part.name);
            drilled.push((title.clone(), used, marks));
            let safety = match material.family {
                Family::Metal => "Clamp it down, use a drill bit made for metal and wear eye protection. The chips are sharp and hot.",
                _ => "Put scrap wood underneath and wear eye protection.",
            };
            push(
                "drill",
                title,
                lines,
                drill_tools(&drilled_holes, countersunk),
                std::slice::from_ref(&part.id),
                std::slice::from_ref(&part.id),
                Some(safety),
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

    if graph.joints.len() > 1 && !sewn_only {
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

    let case_top = made
        .iter()
        .filter(|(p, _)| p.resolved.as_ref().is_some_and(|r| r.wall.is_some()))
        .filter_map(|(p, _)| bounds(p))
        .map(|(_, high)| high[1])
        .reduce(f32::max);
    let mut assembled: Vec<(String, Vec<Fastener>, bool, Option<[f32; 3]>)> = Vec::new();
    for join in assembly::plan(graph, &hardware_layout) {
        let Join { moving, fixed, joints, slide, awkward } = &join;
        let moving_name = group_name(graph, moving);
        let fixed_name = group_name(graph, fixed);
        let plastic = moving.iter().chain(fixed).all(|id| is_printed(id));
        let metal = moving.iter().chain(fixed).any(|id| family(id) == Some(Family::Metal));
        let glue = if plastic { "superglue" } else if metal { "two-part epoxy glue" } else { "wood glue" };
        let name = |id: &str| graph.part(id).map_or("", |p| p.name.as_str());
        let mut details = Vec::new();
        let mut used: Vec<String> = Vec::new();
        let mut here: Vec<Fastener> = Vec::new();
        if moving.len() > 1 || fixed.len() > 1 {
            let built: Vec<&str> = [(moving, &moving_name), (fixed, &fixed_name)].iter().filter(|g| g.0.len() > 1).map(|g| g.1.as_str()).collect();
            details.push(format!("Use what you already put together: the {}.", built.join(", and the ")));
        }
        if let Some(first) = joints.first() {
            let (base, added) = if fixed.contains(&first.a) { (&first.a, &first.b) } else { (&first.b, &first.a) };
            if let (Some(base), Some(added)) = (graph.part(base), graph.part(added)) {
                details.push(seat(base, added).unwrap_or_else(|| format!("Fit the {} onto the {}.", added.name, base.name)));
            }
        }
        if *awkward {
            details.push("This one is a tight fit. Try it without glue first and ask a helper to hold the parts.".into());
        }
        let mut dowelled = false;
        let mut screwed: Vec<Fastener> = Vec::new();
        for joint in joints {
            let mine: Vec<Fastener> = hardware_layout.iter().filter(|f| f.joint == joint.id).cloned().collect();
            let hardware = joint.hardware.as_deref().and_then(|id| catalog.material(id));
            match mine.first().map(|f| f.kind) {
                Some(FastenerKind::Dowel) => {
                    let holder = if fixed.contains(&mine[0].into) { &mine[0].into } else { &mine[0].through };
                    let other = if holder == &mine[0].into { &mine[0].through } else { &mine[0].into };
                    let sticking = if holder == &mine[0].into { mine[0].depth_through } else { mine[0].depth_into };
                    details.push(format!(
                        "Put a drop of {glue} in the holes and tap {} into the {}, where the {} goes. {} should stick out about {} mm.",
                        if mine.len() == 1 { "1 dowel".to_string() } else { format!("{} dowels", mine.len()) },
                        name(holder),
                        name(other),
                        if mine.len() == 1 { "It" } else { "They" },
                        mm(sticking.round())
                    ));
                    dowelled = true;
                }
                Some(FastenerKind::Screw | FastenerKind::Bolt) => screwed.extend(mine.iter().cloned()),
                None if [&joint.a, &joint.b].iter().any(|id| family(id) == Some(Family::Textile)) => {
                    let soft = |id: &str| family(id) == Some(Family::Textile);
                    if soft(&joint.a) && soft(&joint.b) {
                        details.push(format!("Pin the {} to the {} where they meet, then sew them together with two rows of stitches.", name(&joint.b), name(&joint.a)));
                        used.extend(tools(&["Sewing machine or needle", "Pins"]));
                    } else {
                        let (cloth, solid) = if soft(&joint.a) { (&joint.a, &joint.b) } else { (&joint.b, &joint.a) };
                        details.push(format!("Wrap the end of the {} around the {}, then sew or knot it back onto itself so it can't slip off.", name(cloth), name(solid)));
                        used.extend(tools(&["Sewing machine or needle"]));
                    }
                }
                None => {
                    if joint.glue {
                        details.push(if plastic {
                            format!("Put a small drop of superglue where the {} meets the {}. Keep it away from anything that has to move.", name(&joint.a), name(&joint.b))
                        } else {
                            format!("Spread {glue} where the {} meets the {}.", name(&joint.a), name(&joint.b))
                        });
                        used.extend(tools(&[if plastic { "Superglue" } else { "Clamps or a helper" }]));
                    }
                    if let Some(hardware) = hardware {
                        details.push(format!("Fix them with {} × {}, placed where the two parts meet.", joint.count, hardware.name.to_lowercase()));
                        used.extend(tools(&["Drill", "Screwdriver bit"]));
                    }
                }
            }
            here.extend(mine);
        }
        if dowelled {
            if joints.iter().any(|j| j.glue) {
                details.push(format!("Spread a thin line of {glue} on the faces that will touch."));
            }
            let way = match slide {
                Some((1, _)) => "Lower",
                Some((0, s)) if *s > 0.0 => "From the right, slide",
                Some((0, _)) => "From the left, slide",
                Some((_, s)) if *s > 0.0 => "From the front, slide",
                Some(_) => "From the back, slide",
                None => "Push",
            };
            details.push(format!("{way} the {moving_name} straight onto all the dowels at the same time, until there is no gap."));
            used.extend(tools(&["Mallet", "Clamps or a helper", "Square", "Damp cloth"]));
        }
        for (i, f) in screwed.iter_mut().enumerate() {
            f.number = i as u32 + 1;
        }
        if let Some(first) = screwed.first().cloned() {
            if !dowelled && joints.iter().any(|j| j.glue) {
                details.push(format!("Spread a thin line of {glue} where the parts will touch."));
            }
            details.push("Clamp the parts in position and check the corner with a square.".into());
            let mut done: Vec<&str> = Vec::new();
            for f in &screwed {
                if done.contains(&f.joint.as_str()) {
                    continue;
                }
                done.push(&f.joint);
                let group: Vec<&Fastener> = screwed.iter().filter(|o| o.joint == f.joint).collect();
                let material = catalog.material(&f.hardware);
                if f.kind == FastenerKind::Bolt {
                    details.push(format!(
                        "Line up the holes in the {} and the {}. Push {} {} ({}) through from the {} face, put a washer and nut on the other side and tighten.",
                        name(&f.through),
                        name(&f.into),
                        group.len(),
                        if group.len() == 1 { "bolt" } else { "bolts" },
                        material.map_or_else(String::new, |m| m.name.to_lowercase()),
                        face(f, true)
                    ));
                    for bolt in group {
                        if let Some(part) = graph.part(&bolt.through) {
                            details.push(format!("Bolt {}: {}.", bolt.number, from_edges(part, bolt.start, axis_of(bolt))));
                        }
                    }
                    continue;
                }
                let pilot = material.and_then(|m| m.drilling.as_ref()).map_or(3.0, |d| d.hole_mm);
                let through = name(&f.through);
                details.push(format!(
                    "Through the holes in the {through}, drill {} mm pilot holes {} mm into the {}. This stops the wood splitting.",
                    mm(pilot),
                    mm((f.depth_into + 1.0).round()),
                    name(&f.into)
                ));
                details.push(format!(
                    "Drive {} screws ({}) in through the {} face of the {through}. Stop when each head is flush; any tighter strips the hole.",
                    group.len(),
                    material.map_or_else(String::new, |m| m.name.to_lowercase()),
                    face(f, true)
                ));
                for screw in group {
                    if let Some(part) = graph.part(&screw.through) {
                        details.push(format!("Screw {}: {}.", screw.number, from_edges(part, screw.start, axis_of(screw))));
                    }
                }
            }
            if first.direction[1] > 0.5 && first.kind == FastenerKind::Screw {
                details.push("You drive these from underneath, so rest the work across two chairs or have a helper hold it.".into());
            }
            if screwed.iter().any(|f| f.kind == FastenerKind::Screw) {
                used.extend(tools(&["Screwdriver bit"]));
            }
            if screwed.iter().any(|f| f.kind == FastenerKind::Bolt) {
                used.extend(tools(&["Spanner"]));
            }
            used.extend(tools(&["Drill", "Clamps or a helper", "Square"]));
        }
        used.sort();
        used.dedup();
        for f in &mut here {
            if let Some(renumbered) = screwed.iter().find(|s| s.joint == f.joint && s.start == f.start) {
                f.number = renumbered.number;
            }
        }
        here.sort_by_key(|f| (f.kind == FastenerKind::Dowel, f.number));
        let mut title = format!("Attach the {moving_name} to the {fixed_name}");
        while assembled.iter().any(|a| a.0 == title) {
            title.push_str(" again");
        }
        let closes = case_top.is_some_and(|top| moving.iter().filter_map(|id| graph.part(id).and_then(bounds)).all(|(_, high)| high[1] >= top - 1.0));
        let away = slide.map(|(axis, sign)| std::array::from_fn(|k| if k == axis { sign } else { 0.0 }));
        assembled.push((title.clone(), here, closes, away));
        let shown: Vec<String> = fixed.iter().chain(moving).cloned().collect();
        push(
            "assemble",
            title,
            details,
            used,
            &shown,
            moving,
            None,
            if plastic {
                "The parts are seated and anything meant to move still does."
            } else if sewn_only {
                "The seam holds when you pull on it firmly."
            } else {
                "No gap between the parts, and the corners are square."
            },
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
    let (checks, passed): (&[&str], &str) = if sewn_only {
        (&["Pull firmly on every seam and strap.", "Sew again anywhere a stitch has opened.", "Add weight gradually. Its strength has not been calculated."], "No seam opens when you pull it.")
    } else {
        (
            &["Stand it where it will live and push gently from each side.", "Tighten anything that wobbles and should not.", "Add weight gradually. Its strength has not been calculated."],
            "It stands level and does not rock.",
        )
    };
    push("check", "Check it before you use it".into(), checks.iter().map(|c| c.to_string()).collect(), Vec::new(), &all, &[], None, passed);
    for step in &mut out {
        if step.phase == "drill"
            && let Some((_, fasteners, marks)) = drilled.iter().find(|d| d.0 == step.title)
        {
            step.marks = marks.clone();
            if fasteners.iter().any(|f| f.kind == FastenerKind::Dowel) {
                step.details.push("Tip: drill one side of each dowel joint from these measurements, then put dowel centre points in those holes and press the other part against them to mark it. They line up even if you measured a little off.".into());
                step.tools.push("Dowel centre points".into());
            }
            step.fasteners = fasteners.clone();
        }
        if step.phase == "assemble"
            && let Some((_, fasteners, closes, slide)) = assembled.iter().find(|a| a.0 == step.title)
        {
            step.slide = *slide;
            step.focus = around(fasteners);
            step.fasteners = fasteners.clone();
            step.closes = *closes;
            step.marks = fasteners
                .iter()
                .filter(|f| f.kind != FastenerKind::Dowel)
                .filter_map(|f| {
                    let part = graph.part(&f.through)?;
                    let drill = catalog.material(&f.hardware)?.drilling.as_ref()?;
                    Some(Mark {
                        number: f.number,
                        part: part.id.clone(),
                        at: f.start,
                        bit_mm: drill.clearance_mm.unwrap_or(drill.diameter_mm),
                        depth_mm: None,
                        measures: measures(part, f.start, axis_of(f)),
                    })
                })
                .collect();
        }
    }
    out
}
