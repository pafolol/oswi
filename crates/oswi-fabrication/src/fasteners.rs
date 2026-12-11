use crate::checks::bounds;
use crate::made_parts;
use oswi_catalog::{Catalog, Drilling, FastenerKind, Material};
use oswi_core::fabrication::Joint;
use oswi_core::graph::Part;
use oswi_core::{Finding, ProductGraph, Severity};
use serde::Serialize;

pub(crate) type Point = [f32; 3];
pub(crate) type Box3 = (Point, Point);

const TOUCH_MM: f32 = 1.0;
const DRILL_REACH_MM: f32 = 160.0;
const MIN_BITE_MM: f32 = 10.0;

#[derive(Debug, Clone, Serialize)]
pub struct Fastener {
    pub joint: String,
    pub hardware: String,
    pub kind: FastenerKind,
    pub number: u32,
    pub through: String,
    pub into: String,
    pub start: Point,
    pub direction: Point,
    pub length: f32,
    pub diameter: f32,
    pub depth_through: f32,
    pub depth_into: f32,
}

impl Fastener {
    pub(crate) fn end(&self) -> Point {
        std::array::from_fn(|k| self.start[k] + self.direction[k] * self.length)
    }

    pub(crate) fn meeting_point(&self) -> Point {
        std::array::from_fn(|k| self.start[k] + self.direction[k] * self.depth_through)
    }
}

#[derive(Debug, Clone, Copy)]
pub(crate) struct Contact {
    pub axis: usize,
    pub plane: f32,
    pub area: Box3,
}

fn square(part: &Part) -> bool {
    part.rotation.iter().all(|r| (r / 90.0 - (r / 90.0).round()).abs() < 0.001)
}

pub(crate) fn contact(a: &Part, b: &Part) -> Option<Contact> {
    if !square(a) || !square(b) {
        return None;
    }
    let ((al, ah), (bl, bh)) = (bounds(a)?, bounds(b)?);
    let low: Point = std::array::from_fn(|k| al[k].max(bl[k]));
    let high: Point = std::array::from_fn(|k| ah[k].min(bh[k]));
    let overlap: Point = std::array::from_fn(|k| high[k] - low[k]);
    let axis = (0..3).filter(|&k| overlap[k].abs() <= TOUCH_MM).find(|&k| (0..3).all(|o| o == k || overlap[o] > TOUCH_MM))?;
    let plane = (low[axis] + high[axis]) / 2.0;
    let mut area = (low, high);
    area.0[axis] = plane;
    area.1[axis] = plane;
    Some(Contact { axis, plane, area })
}

fn spread(low: f32, high: f32, count: u32) -> Vec<f32> {
    let length = high - low;
    if count <= 1 {
        return vec![low + length / 2.0];
    }
    let margin = (length * 0.15).clamp((length / 4.0).min(12.0), 50.0);
    (0..count).map(|i| low + margin + (length - 2.0 * margin) * i as f32 / (count - 1) as f32).collect()
}

fn gap_between(a: &Fastener, b: &Fastener) -> f32 {
    let (ae, be) = (a.end(), b.end());
    let mut best = f32::MAX;
    for i in 0..=24 {
        let p: Point = std::array::from_fn(|k| a.start[k] + (ae[k] - a.start[k]) * i as f32 / 24.0);
        let along: Point = std::array::from_fn(|k| be[k] - b.start[k]);
        let length: f32 = along.iter().map(|v| v * v).sum();
        let t = if length == 0.0 { 0.0 } else { ((0..3).map(|k| (p[k] - b.start[k]) * along[k]).sum::<f32>() / length).clamp(0.0, 1.0) };
        let d: f32 = (0..3).map(|k| (p[k] - b.start[k] - along[k] * t).powi(2)).sum::<f32>().sqrt();
        best = best.min(d);
    }
    best - (a.diameter + b.diameter) / 2.0
}

fn shares_a_part(a: &Fastener, b: &Fastener) -> bool {
    [&a.through, &a.into].iter().any(|p| **p == b.through || **p == b.into)
}

#[derive(Debug, Default)]
pub(crate) struct Layout {
    pub fasteners: Vec<Fastener>,
    pub findings: Vec<Finding>,
}

fn warn(rule: &str, message: String, suggestion: &str, parts: &[&Part]) -> Finding {
    Finding {
        rule: rule.into(),
        severity: Severity::Warning,
        message,
        suggestion: suggestion.into(),
        parts: parts.iter().map(|p| p.id.clone()).collect(),
    }
}

fn place(joint: &Joint, a: &Part, b: &Part, hardware: &Material, drill: &Drilling, out: &mut Layout) {
    let Some(touch) = contact(a, b) else { return };
    let Some(length) = hardware.length_mm else { return };
    let (Some(ab), Some(bb)) = (bounds(a), bounds(b)) else { return };
    let n = touch.axis;
    let depth_of = |x: &Box3| x.1[n] - x.0[n];
    let a_thinner = depth_of(&ab) <= depth_of(&bb);
    let (mut through, mut into) = if a_thinner { ((a, ab), (b, bb)) } else { ((b, bb), (a, ab)) };

    let (depth_through, depth_into) = match drill.kind {
        FastenerKind::Screw => {
            let fits = |t: &Box3, r: &Box3| depth_of(t) + MIN_BITE_MM <= length && length - depth_of(t) < depth_of(r);
            if !fits(&through.1, &into.1) && fits(&into.1, &through.1) {
                std::mem::swap(&mut through, &mut into);
            }
            let thick = depth_of(&through.1);
            if thick + MIN_BITE_MM > length {
                out.findings.push(warn(
                    "screw_too_short",
                    format!("{} is too short to join {} and {}.", hardware.name, a.name, b.name),
                    "Use a longer screw, or dowels.",
                    &[a, b],
                ));
                return;
            }
            if length - thick >= depth_of(&into.1) {
                out.findings.push(warn(
                    "screw_pokes_through",
                    format!("{} would poke out of the far side of {}.", hardware.name, into.0.name),
                    "Use a shorter screw.",
                    &[into.0],
                ));
            }
            (thick, length - thick)
        }
        FastenerKind::Dowel => {
            let limit = |x: &Box3| (depth_of(x) - 3.0).max(1.0);
            let first = 14.0f32.min(limit(&through.1));
            (first, (length - first).min(limit(&into.1)))
        }
    };

    let toward = if (into.1.0[n] + into.1.1[n]) > (through.1.0[n] + through.1.1[n]) { 1.0 } else { -1.0 };
    let (low, high) = touch.area;
    let others: [usize; 2] = match n {
        0 => [1, 2],
        1 => [0, 2],
        _ => [0, 1],
    };
    let [u, v] = if high[others[0]] - low[others[0]] >= high[others[1]] - low[others[1]] { others } else { [others[1], others[0]] };
    let middle = (low[v] + high[v]) / 2.0;

    for (i, along) in spread(low[u], high[u], joint.count).into_iter().enumerate() {
        let make = |du: f32, dv: f32| {
            let mut direction = [0.0; 3];
            direction[n] = toward;
            let mut start = [0.0; 3];
            start[n] = touch.plane - toward * depth_through;
            start[u] = along + du;
            start[v] = middle + dv;
            Fastener {
                joint: joint.id.clone(),
                hardware: hardware.id.clone(),
                kind: drill.kind,
                number: i as u32 + 1,
                through: through.0.id.clone(),
                into: into.0.id.clone(),
                start,
                direction,
                length: depth_through + depth_into,
                diameter: drill.diameter_mm,
                depth_through,
                depth_into,
            }
        };
        let clear = |f: &Fastener| out.fasteners.iter().all(|o| !shares_a_part(f, o) || gap_between(f, o) >= 1.0);
        let inside = |f: &Fastener| {
            let edge = drill.diameter_mm / 2.0 + 2.0;
            [u, v].iter().all(|&k| f.start[k] >= low[k] + edge && f.start[k] <= high[k] - edge)
        };
        let nudges = [0.0, -14.0, 14.0, -22.0, 22.0, -32.0, 32.0];
        let moved = nudges
            .iter()
            .flat_map(|&du| [0.0, -7.0, 7.0].map(|dv| make(du, dv)))
            .find(|f| inside(f) && clear(f));
        let fastener = moved.unwrap_or_else(|| {
            let f = make(0.0, 0.0);
            if !clear(&f) {
                out.findings.push(warn(
                    "fasteners_collide",
                    format!("Two pieces of hardware would run into each other where {} meets {}.", a.name, b.name),
                    "Use fewer or shorter pieces of hardware in this joint.",
                    &[a, b],
                ));
            }
            f
        });
        out.fasteners.push(fastener);
    }
}

pub(crate) fn layout(graph: &ProductGraph, catalog: &Catalog) -> Layout {
    let mut out = Layout::default();
    for joint in &graph.joints {
        let (Some(a), Some(b)) = (graph.part(&joint.a), graph.part(&joint.b)) else { continue };
        let Some(hardware) = joint.hardware.as_deref().and_then(|id| catalog.material(id)) else { continue };
        let Some(drill) = &hardware.drilling else { continue };
        place(joint, a, b, hardware, drill, &mut out);
    }
    out
}

fn blocks(part: &Part, fastener: &Fastener) -> bool {
    let Some((low, high)) = bounds(part) else { return false };
    (0..3).all(|k| {
        let reach = fastener.start[k] - fastener.direction[k] * DRILL_REACH_MM;
        let (from, to) = (fastener.start[k].min(reach), fastener.start[k].max(reach));
        let pad = if fastener.direction[k] == 0.0 { fastener.diameter } else { 0.0 };
        to + pad > low[k] + TOUCH_MM && from - pad < high[k] - TOUCH_MM
    })
}

fn volume(graph: &ProductGraph, id: &str) -> f32 {
    graph.part(id).and_then(|p| p.resolved.as_ref()).map_or(0.0, |r| r.size.iter().product())
}

pub(crate) fn base_part(graph: &ProductGraph, catalog: &Catalog) -> Option<String> {
    made_parts(graph, catalog)
        .filter(|(p, _)| graph.joints.iter().any(|j| j.a == p.id || j.b == p.id))
        .map(|(p, _)| p.id.clone())
        .max_by(|a, b| volume(graph, a).total_cmp(&volume(graph, b)))
}

pub(crate) fn upside_down(graph: &ProductGraph, catalog: &Catalog) -> bool {
    let Some(base) = base_part(graph, catalog) else { return false };
    let centre = |p: &Part| bounds(p).map_or(0.0, |(l, h)| (l[1] + h[1]) / 2.0);
    let joined: Vec<&Part> = graph
        .joints
        .iter()
        .filter_map(|j| if j.a == base { graph.part(&j.b) } else if j.b == base { graph.part(&j.a) } else { None })
        .collect();
    let Some(top) = graph.part(&base) else { return false };
    let flat = top.resolved.as_ref().is_some_and(|r| r.wall.is_none() && r.size[1] < r.size[0].min(r.size[2]));
    let below = joined.iter().filter(|p| centre(p) < centre(top)).count();
    flat && below * 2 > joined.len()
}

pub(crate) fn order<'a>(graph: &'a ProductGraph, catalog: &Catalog, fasteners: &[Fastener]) -> Vec<(&'a Joint, String, String)> {
    let mut placed: Vec<String> = base_part(graph, catalog).into_iter().collect();
    let mut remaining: Vec<&Joint> = graph.joints.iter().collect();
    let mut out = Vec::new();
    let needs_drill = |j: &Joint| fasteners.iter().filter(|f| f.joint == j.id && f.kind == FastenerKind::Screw).collect::<Vec<_>>();
    while !remaining.is_empty() {
        let connected: Vec<usize> = (0..remaining.len())
            .filter(|&i| placed.contains(&remaining[i].a) || placed.contains(&remaining[i].b))
            .collect();
        let Some(&first) = connected.first() else {
            let start = &remaining[0];
            let seed = if volume(graph, &start.a) >= volume(graph, &start.b) { &start.a } else { &start.b };
            placed.push(seed.clone());
            continue;
        };
        let cost = |i: usize| {
            let joint = remaining[i];
            let new: Vec<&Part> = [&joint.a, &joint.b].into_iter().filter(|id| !placed.contains(id)).filter_map(|id| graph.part(id)).collect();
            let in_the_way = remaining
                .iter()
                .filter(|other| other.id != joint.id)
                .flat_map(|other| needs_drill(other))
                .filter(|f| new.iter().any(|p| p.id != f.through && p.id != f.into && blocks(p, f)))
                .count();
            let blocked_now = needs_drill(joint)
                .iter()
                .filter(|f| placed.iter().filter_map(|id| graph.part(id)).any(|p| p.id != f.through && p.id != f.into && blocks(p, f)))
                .count();
            (in_the_way, blocked_now, usize::from(needs_drill(joint).is_empty()))
        };
        let at = connected.iter().copied().min_by_key(|&i| cost(i)).unwrap_or(first);
        let joint = remaining.remove(at);
        let (base, added) = if placed.contains(&joint.a) { (&joint.a, &joint.b) } else { (&joint.b, &joint.a) };
        out.push((joint, base.clone(), added.clone()));
        if !placed.contains(added) {
            placed.push(added.clone());
        }
    }
    out
}
