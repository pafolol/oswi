//! Kinematics of the typed links in the product graph: where every moving part is for given joint
//! values. Pure geometry (no forces, no masses, no friction). Everything here is computed from the
//! links the design declares; nothing is animated by hand.

use oswi_core::ProductGraph;
use oswi_core::link::{Link, LinkKind};
use serde::Serialize;
use std::collections::BTreeMap;

type V = [f64; 3];
/// Row-major rigid transform.
type M = [[f64; 4]; 4];

const IDENTITY: M = [[1.0, 0.0, 0.0, 0.0], [0.0, 1.0, 0.0, 0.0], [0.0, 0.0, 1.0, 0.0], [0.0, 0.0, 0.0, 1.0]];

fn mul(a: &M, b: &M) -> M {
    let mut out = [[0.0; 4]; 4];
    for (i, row) in out.iter_mut().enumerate() {
        for (j, cell) in row.iter_mut().enumerate() {
            *cell = (0..4).map(|k| a[i][k] * b[k][j]).sum();
        }
    }
    out
}

fn v(a: [f32; 3]) -> V {
    a.map(f64::from)
}

fn cross(a: V, b: V) -> V {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

fn add(a: V, b: V) -> V {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

fn scale(a: V, k: f64) -> V {
    a.map(|c| c * k)
}

fn translation(t: V) -> M {
    let mut m = IDENTITY;
    for k in 0..3 {
        m[k][3] = t[k];
    }
    m
}

/// Rotation by `angle` radians about the line through `point` along the unit `axis` (Rodrigues).
fn rotation(point: V, axis: V, angle: f64) -> M {
    let (s, c) = angle.sin_cos();
    let t = 1.0 - c;
    let [x, y, z] = axis;
    let r = [
        [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
        [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
        [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
    ];
    let mut m = IDENTITY;
    for i in 0..3 {
        for j in 0..3 {
            m[i][j] = r[i][j];
        }
        m[i][3] = point[i] - (0..3).map(|j| r[i][j] * point[j]).sum::<f64>();
    }
    m
}

/// Column-major, the layout three.js `Matrix4.fromArray` reads.
fn column_major(m: &M) -> [f32; 16] {
    std::array::from_fn(|n| m[n % 4][n / 4] as f32)
}

#[derive(Debug, Clone, Serialize)]
pub struct PartPose {
    pub part: String,
    /// World transform to apply on top of the drawn placement (column-major 4x4, mm).
    pub matrix: [f32; 16],
}

#[derive(Debug, Clone, Serialize)]
pub struct Output {
    pub link: String,
    pub key: String,
    pub label: String,
    pub value: f32,
    pub unit: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Pose {
    /// Final value of every link (degrees or mm), after limits and couplings.
    pub values: BTreeMap<String, f32>,
    pub parts: Vec<PartPose>,
    /// Links whose requested value was cut to their limits.
    pub clamped: Vec<String>,
    /// Cranks whose rod cannot reach the slider at this angle (the linkage jams).
    pub locked: Vec<String>,
    pub outputs: Vec<Output>,
}

fn order(links: &[Link]) -> Result<Vec<usize>, String> {
    let mut done: Vec<usize> = Vec::new();
    while done.len() < links.len() {
        let before = done.len();
        for (i, l) in links.iter().enumerate() {
            if done.contains(&i) {
                continue;
            }
            let ready = |id: &Option<String>| match id {
                None => Ok(true),
                Some(id) => links.iter().position(|o| o.id == *id).map(|j| done.contains(&j)).ok_or_else(|| format!("el enlace `{}` apunta a `{id}`, que no existe", l.id)),
            };
            if ready(&l.parent)? && ready(&l.driver)? {
                done.push(i);
            }
        }
        if done.len() == before {
            return Err("los enlaces forman un ciclo (padre o driver)".into());
        }
    }
    Ok(done)
}

struct Crank {
    s: f64,
    s0: f64,
    rod_turn: f64,
    pin: V,
}

/// Slider position along the slide direction and rod turn for a crank angle, or None when the rod is too short.
fn crank(link: &Link, theta: f64) -> Option<Crank> {
    let (r, l, e) = (f64::from(link.crank_radius), f64::from(link.rod_length), f64::from(link.offset));
    let (u, w) = (v(link.slide_axis), v(link.axis));
    let vv = cross(w, u);
    let reach = |angle: f64| -> Option<(f64, f64)> {
        let sin = r * angle.sin() - e;
        let along = l * l - sin * sin;
        (along >= 0.0).then(|| (r * angle.cos() + along.sqrt(), (e - r * angle.sin()).atan2(along.sqrt())))
    };
    let (s0, turn0) = reach(0.0)?;
    let (s, turn) = reach(theta)?;
    let pivot = v(link.pivot);
    let pin = add(pivot, add(scale(u, r * theta.cos()), scale(vv, r * theta.sin())));
    Some(Crank { s, s0, rod_turn: turn - turn0, pin })
}

/// Where every part is for the requested joint values (link id -> degrees or mm; missing means as drawn).
pub fn solve(graph: &ProductGraph, requested: &BTreeMap<String, f32>) -> Result<Pose, String> {
    let links = &graph.links;
    for l in links {
        if let Some(id) = l.moved().find(|id| graph.part(id).is_none()) {
            return Err(format!("el enlace `{}` mueve la pieza `{id}`, que ya no existe", l.id));
        }
    }
    let mut values: BTreeMap<String, f32> = BTreeMap::new();
    let mut frames: BTreeMap<String, M> = BTreeMap::new();
    let (mut clamped, mut locked, mut outputs, mut parts) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    let emit = |parts: &mut Vec<PartPose>, ids: &[String], m: &M| {
        for id in ids {
            parts.push(PartPose { part: id.clone(), matrix: column_major(m) });
        }
    };
    for i in order(links)? {
        let l = &links[i];
        let parent = l.parent.as_ref().map_or(IDENTITY, |p| frames[p]);
        let mut value = match l.kind {
            LinkKind::Fixed => 0.0,
            LinkKind::Gear | LinkKind::Belt => {
                let driven = values[l.driver.as_ref().ok_or("falta el driver")?];
                let sign = if l.kind == LinkKind::Gear { -1.0 } else { 1.0 };
                sign * l.ratio * driven
            }
            _ => requested.get(&l.id).copied().unwrap_or(0.0),
        };
        if !value.is_finite() {
            value = 0.0;
        }
        if matches!(l.kind, LinkKind::Revolute | LinkKind::Prismatic | LinkKind::Crank) {
            let cut = value.clamp(l.min, l.max);
            if cut != value {
                clamped.push(l.id.clone());
            }
            value = cut;
        }
        values.insert(l.id.clone(), value);
        let (pivot, axis) = (v(l.pivot), v(l.axis));
        let frame = match l.kind {
            LinkKind::Fixed => parent,
            LinkKind::Prismatic => mul(&parent, &translation(scale(axis, f64::from(value)))),
            _ => mul(&parent, &rotation(pivot, axis, f64::from(value).to_radians())),
        };
        frames.insert(l.id.clone(), frame);
        emit(&mut parts, &l.parts, &frame);
        let unit = l.unit().to_owned();
        let mut output = |key: &str, label: &str, value: f32, unit: &str| outputs.push(Output { link: l.id.clone(), key: key.into(), label: label.into(), value, unit: unit.into() });
        match l.kind {
            LinkKind::Crank => {
                let theta = f64::from(value).to_radians();
                match crank(l, theta) {
                    Some(c) => {
                        let (u, w) = (v(l.slide_axis), v(l.axis));
                        let pin0 = add(v(l.pivot), scale(u, f64::from(l.crank_radius)));
                        let turn = rotation(pin0, w, c.rod_turn);
                        let rod = mul(&parent, &mul(&translation([c.pin[0] - pin0[0], c.pin[1] - pin0[1], c.pin[2] - pin0[2]]), &turn));
                        emit(&mut parts, &l.rod_parts, &rod);
                        emit(&mut parts, &l.slider_parts, &mul(&parent, &translation(scale(u, c.s - c.s0))));
                        output("slider", "Carrera de la corredera", (c.s - c.s0) as f32, "mm");
                        output("rod", "Giro de la biela", c.rod_turn.to_degrees() as f32, "°");
                    }
                    None => {
                        locked.push(l.id.clone());
                        emit(&mut parts, &l.rod_parts, &parent);
                        emit(&mut parts, &l.slider_parts, &parent);
                    }
                }
            }
            LinkKind::Fixed => {}
            _ => output("value", &l.name, value, &unit),
        }
    }
    Ok(Pose { values, parts, clamped, locked, outputs })
}

#[derive(Debug, Clone, Serialize)]
pub struct OutputRange {
    pub link: String,
    pub key: String,
    pub label: String,
    pub unit: String,
    pub min: f32,
    pub max: f32,
    /// max - min over the samples that were reachable.
    pub travel: f32,
}

#[derive(Debug, Clone, Serialize)]
pub struct LinkReport {
    pub id: String,
    pub name: String,
    pub kind: LinkKind,
    pub kind_label: String,
    pub unit: String,
    pub min: f32,
    pub max: f32,
    /// True for gears and belts: they follow another link and cannot be driven alone.
    pub driven: bool,
    pub outputs: Vec<OutputRange>,
    /// Value at which a crank jams (the rod cannot reach), found by bisection.
    pub locks_at: Option<f32>,
}

/// Outputs over the whole range of each free link, with everything else as drawn. Computed by sampling
/// the exact kinematic solution (3600 samples), so a crank-slider's stroke is its real 2r, not an estimate.
pub fn analyze(graph: &ProductGraph) -> Result<Vec<LinkReport>, String> {
    let mut reports = Vec::new();
    for l in &graph.links {
        let driven = matches!(l.kind, LinkKind::Gear | LinkKind::Belt);
        let free = matches!(l.kind, LinkKind::Revolute | LinkKind::Prismatic | LinkKind::Crank);
        let mut report = LinkReport { id: l.id.clone(), name: l.name.clone(), kind: l.kind, kind_label: l.kind.label().into(), unit: l.unit().into(), min: l.min, max: l.max, driven, outputs: Vec::new(), locks_at: None };
        if free {
            let samples = sweep_values(l.min, l.max, 3600);
            let poses: Vec<(f32, Pose)> = samples.iter().map(|&x| solve(graph, &BTreeMap::from([(l.id.clone(), x)])).map(|p| (x, p))).collect::<Result<_, _>>()?;
            report.outputs = ranges(&poses);
            report.locks_at = first_lock(graph, l, &poses)?;
        }
        reports.push(report);
    }
    Ok(reports)
}

fn sweep_values(from: f32, to: f32, steps: usize) -> Vec<f32> {
    (0..=steps).map(|i| from + (to - from) * i as f32 / steps as f32).collect()
}

fn ranges(poses: &[(f32, Pose)]) -> Vec<OutputRange> {
    let mut map: BTreeMap<(String, String), OutputRange> = BTreeMap::new();
    for (_, pose) in poses.iter().filter(|(_, p)| p.locked.is_empty()) {
        for o in &pose.outputs {
            let r = map.entry((o.link.clone(), o.key.clone())).or_insert_with(|| OutputRange { link: o.link.clone(), key: o.key.clone(), label: o.label.clone(), unit: o.unit.clone(), min: o.value, max: o.value, travel: 0.0 });
            r.min = r.min.min(o.value);
            r.max = r.max.max(o.value);
            r.travel = r.max - r.min;
        }
    }
    map.into_values().collect()
}

/// Smallest value at which this link's crank jams, refined by bisection between the last good sample and the first bad one.
fn first_lock(graph: &ProductGraph, l: &Link, poses: &[(f32, Pose)]) -> Result<Option<f32>, String> {
    let jams = |x: f32| solve(graph, &BTreeMap::from([(l.id.clone(), x)])).map(|p| !p.locked.is_empty());
    let Some(at) = poses.iter().position(|(_, p)| !p.locked.is_empty()) else { return Ok(None) };
    if at == 0 {
        return Ok(Some(poses[0].0));
    }
    let (mut good, mut bad) = (poses[at - 1].0, poses[at].0);
    for _ in 0..40 {
        let mid = (good + bad) / 2.0;
        if jams(mid)? { bad = mid } else { good = mid }
    }
    Ok(Some(bad))
}

#[derive(Debug, Clone, Serialize)]
pub struct Step {
    pub value: f32,
    pub pose: Pose,
}

#[derive(Debug, Clone, Serialize)]
pub struct Sweep {
    pub link: String,
    pub unit: String,
    pub steps: Vec<Step>,
    pub outputs: Vec<OutputRange>,
    pub locks_at: Option<f32>,
}

/// Poses of one link moved from `from` to `to` in `steps` equal steps, the other links at `others`.
pub fn sweep(graph: &ProductGraph, link: &str, from: f32, to: f32, steps: usize, others: &BTreeMap<String, f32>) -> Result<Sweep, String> {
    let l = graph.links.iter().find(|l| l.id == link).ok_or_else(|| format!("no existe el enlace `{link}`"))?;
    if !matches!(l.kind, LinkKind::Revolute | LinkKind::Prismatic | LinkKind::Crank) {
        return Err(format!("`{}` es {} y no se mueve por sí solo; mueve el enlace que lo impulsa", l.name, l.kind.label()));
    }
    let steps = steps.clamp(1, 360);
    let mut list = Vec::new();
    for x in sweep_values(from, to, steps) {
        let mut values = others.clone();
        values.insert(link.to_owned(), x);
        list.push((x, solve(graph, &values)?));
    }
    let outputs = ranges(&list);
    let locks_at = first_lock(graph, l, &list)?;
    Ok(Sweep { link: link.to_owned(), unit: l.unit().into(), steps: list.into_iter().map(|(value, pose)| Step { value, pose }).collect(), outputs, locks_at })
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::tests::solid;
    use oswi_catalog::Catalog;
    use oswi_core::Patch;

    pub(crate) fn base(n: usize) -> (ProductGraph, Catalog, Vec<String>) {
        let catalog = Catalog::builtin().unwrap();
        let mut graph = ProductGraph::default();
        for k in 0..n {
            graph.apply(&catalog, Patch::AddSolid { name: format!("P{k}"), solid: solid(["100", "20", "20"], ["0", "0", "0"]) }).unwrap();
        }
        let ids = graph.parts.iter().map(|p| p.id.clone()).collect();
        (graph, catalog, ids)
    }

    pub(crate) fn link(kind: LinkKind, parts: &[String]) -> Link {
        Link {
            id: String::new(),
            name: "enlace".into(),
            kind,
            parent: None,
            parts: parts.to_vec(),
            pivot: [0.0; 3],
            axis: [0.0, 1.0, 0.0],
            min: 0.0,
            max: 0.0,
            driver: None,
            ratio: 1.0,
            slide_axis: [1.0, 0.0, 0.0],
            crank_radius: 0.0,
            rod_length: 0.0,
            offset: 0.0,
            rod_parts: vec![],
            slider_parts: vec![],
        }
    }

    fn add(graph: &mut ProductGraph, catalog: &Catalog, l: Link) -> String {
        let events = graph.apply(catalog, Patch::SetLink { link: l }).unwrap();
        match &events[0] {
            oswi_core::EventPayload::LinkSet { link } => link.id.clone(),
            _ => unreachable!(),
        }
    }

    fn at(pose: &Pose, part: &str, point: V) -> V {
        let m = pose.parts.iter().find(|p| p.part == part).map(|p| p.matrix).unwrap_or_else(|| column_major(&IDENTITY));
        let m = m.map(f64::from);
        std::array::from_fn(|i| m[i] * point[0] + m[4 + i] * point[1] + m[8 + i] * point[2] + m[12 + i])
    }

    fn crank_graph(r: f32, l: f32, e: f32) -> (ProductGraph, String) {
        let (mut g, c, ids) = base(3);
        let mut k = link(LinkKind::Crank, &ids[..1]);
        k.axis = [0.0, 0.0, 1.0];
        k.crank_radius = r;
        k.rod_length = l;
        k.offset = e;
        k.rod_parts = ids[1..2].to_vec();
        k.slider_parts = ids[2..].to_vec();
        let id = add(&mut g, &c, k);
        (g, id)
    }

    #[test]
    fn crank_slider_stroke_is_twice_the_crank_radius_and_positions_follow_the_formula() {
        let (g, id) = crank_graph(30.0, 100.0, 0.0);
        let report = analyze(&g).unwrap().remove(0);
        let slider = report.outputs.iter().find(|o| o.key == "slider").unwrap();
        assert!((slider.travel - 60.0).abs() < 1e-3, "{slider:?}");
        assert!(report.locks_at.is_none());
        // Drawn at angle 0 the slider is farthest (r + L); at 90 deg it is at sqrt(L^2 - r^2): a move of that minus (r + L) back.
        let quarter = solve(&g, &BTreeMap::from([(id.clone(), 90.0)])).unwrap();
        let expected = (100.0_f64.powi(2) - 30.0_f64.powi(2)).sqrt() - 130.0;
        let got = quarter.outputs.iter().find(|o| o.key == "slider").unwrap().value;
        assert!((f64::from(got) - expected).abs() < 1e-3, "{got} vs {expected}");
        let half = solve(&g, &BTreeMap::from([(id, 180.0)])).unwrap();
        assert!((half.outputs.iter().find(|o| o.key == "slider").unwrap().value + 60.0).abs() < 1e-3);
    }

    #[test]
    fn the_rod_keeps_its_length_and_stays_attached_to_the_crank_pin_and_slider() {
        let (g, id) = crank_graph(30.0, 100.0, 12.0);
        let ids: Vec<String> = g.parts.iter().map(|p| p.id.clone()).collect();
        let (e, r, l) = (12.0_f64, 30.0_f64, 100.0_f64);
        let s0 = r + (l * l - e * e).sqrt();
        let (pin0, wrist0) = ([r, 0.0, 0.0], [s0, e, 0.0]);
        for angle in [0.0_f32, 35.0, 90.0, 140.0, 200.0, 310.0] {
            let pose = solve(&g, &BTreeMap::from([(id.clone(), angle)])).unwrap();
            assert!(pose.locked.is_empty());
            let t = f64::from(angle).to_radians();
            let pin = at(&pose, &ids[0], pin0);
            assert!((pin[0] - r * t.cos()).abs() < 1e-3 && (pin[1] - r * t.sin()).abs() < 1e-3, "pin at {angle}: {pin:?}");
            let (rod_pin, rod_wrist) = (at(&pose, &ids[1], pin0), at(&pose, &ids[1], wrist0));
            let slider_wrist = at(&pose, &ids[2], wrist0);
            let d = |a: V, b: V| (0..3).map(|k| (a[k] - b[k]).powi(2)).sum::<f64>().sqrt();
            assert!(d(rod_pin, pin) < 1e-3, "rod end leaves the crank pin at {angle}");
            assert!(d(rod_wrist, slider_wrist) < 1e-3, "rod end leaves the slider at {angle}");
            assert!((d(rod_pin, rod_wrist) - l).abs() < 1e-3, "rod length changes at {angle}");
            assert!((slider_wrist[1] - e).abs() < 1e-6, "slider leaves its line");
        }
    }

    #[test]
    fn a_rod_shorter_than_the_crank_jams_and_the_angle_is_reported() {
        let (g, id) = crank_graph(50.0, 30.0, 0.0);
        let report = analyze(&g).unwrap().remove(0);
        let at = report.locks_at.expect("must jam");
        // The rod runs out of reach where r sin(theta) = L.
        let expected = (30.0_f64 / 50.0).asin().to_degrees();
        assert!((f64::from(at) - expected).abs() < 0.01, "{at} vs {expected}");
        let jammed = solve(&g, &BTreeMap::from([(id, 90.0)])).unwrap();
        assert_eq!(jammed.locked.len(), 1);
    }

    #[test]
    fn a_hinge_stops_at_its_limit_and_a_door_swings_about_its_pivot() {
        let (mut g, c, ids) = base(1);
        let mut h = link(LinkKind::Revolute, &ids);
        h.pivot = [50.0, 0.0, 0.0];
        h.min = 0.0;
        h.max = 90.0;
        let id = add(&mut g, &c, h);
        let pose = solve(&g, &BTreeMap::from([(id.clone(), 140.0)])).unwrap();
        assert_eq!(pose.values[&id], 90.0);
        assert_eq!(pose.clamped, vec![id.clone()]);
        // A point at the pivot stays put; a point 100 mm away on x turns to 100 mm along -z... about +y: x' = x cos, z' = -x sin.
        let tip = at(&pose, &ids[0], [150.0, 0.0, 0.0]);
        assert!((tip[0] - 50.0).abs() < 1e-4 && (tip[2] + 100.0).abs() < 1e-4, "{tip:?}");
        assert!(sweep(&g, &id, 0.0, 90.0, 9, &BTreeMap::new()).unwrap().steps.len() == 10);
    }

    #[test]
    fn a_gear_turns_the_other_way_and_a_belt_the_same_way_by_the_ratio() {
        let (mut g, c, ids) = base(3);
        let mut a = link(LinkKind::Revolute, &ids[..1]);
        a.min = -180.0;
        a.max = 180.0;
        let a = add(&mut g, &c, a);
        let mut gear = link(LinkKind::Gear, &ids[1..2]);
        (gear.driver, gear.ratio) = (Some(a.clone()), 2.0);
        let gear = add(&mut g, &c, gear);
        let mut belt = link(LinkKind::Belt, &ids[2..]);
        (belt.driver, belt.ratio) = (Some(a.clone()), 0.5);
        let belt = add(&mut g, &c, belt);
        let pose = solve(&g, &BTreeMap::from([(a, 30.0)])).unwrap();
        assert_eq!(pose.values[&gear], -60.0);
        assert_eq!(pose.values[&belt], 15.0);
    }

    #[test]
    fn a_child_link_rides_on_its_parent() {
        let (mut g, c, ids) = base(2);
        let mut slide = link(LinkKind::Prismatic, &ids[..1]);
        slide.axis = [1.0, 0.0, 0.0];
        slide.max = 200.0;
        let slide = add(&mut g, &c, slide);
        let mut hinge = link(LinkKind::Revolute, &ids[1..]);
        hinge.parent = Some(slide.clone());
        hinge.pivot = [0.0, 0.0, 0.0];
        hinge.max = 180.0;
        let hinge = add(&mut g, &c, hinge);
        let pose = solve(&g, &BTreeMap::from([(slide, 80.0), (hinge, 90.0)])).unwrap();
        let tip = at(&pose, &ids[1], [10.0, 0.0, 0.0]);
        assert!((tip[0] - 80.0).abs() < 1e-4 && (tip[2] + 10.0).abs() < 1e-4, "{tip:?}");
    }

    #[test]
    fn patches_refuse_cycles_double_drivers_and_missing_parts() {
        let (mut g, c, ids) = base(2);
        let a = add(&mut g, &c, { let mut l = link(LinkKind::Revolute, &ids[..1]); l.max = 90.0; l });
        let mut again = link(LinkKind::Revolute, &ids[..1]);
        again.max = 90.0;
        assert!(g.apply(&c, Patch::SetLink { link: again }).is_err(), "one part, one link");
        let mut ghost = link(LinkKind::Revolute, &["P99".to_owned()]);
        ghost.max = 90.0;
        assert!(g.apply(&c, Patch::SetLink { link: ghost }).is_err());
        let mut cyc = g.links[0].clone();
        cyc.parent = Some(a.clone());
        assert!(g.apply(&c, Patch::SetLink { link: cyc }).is_err(), "self parent");
        let mut gear = link(LinkKind::Gear, &ids[1..]);
        gear.driver = Some("L99".into());
        assert!(g.apply(&c, Patch::SetLink { link: gear }).is_err());
        let mut bad = link(LinkKind::Revolute, &ids[1..]);
        bad.min = 10.0;
        bad.max = 5.0;
        assert!(g.apply(&c, Patch::SetLink { link: bad }).is_err());
        // Removing a part removes the link that moves it.
        g.apply(&c, Patch::RemovePart { part_id: ids[0].clone() }).unwrap();
        assert!(g.links.is_empty());
    }

    #[test]
    fn graphs_saved_before_links_existed_still_load() {
        let (g, _, _) = base(1);
        let mut json = serde_json::to_value(&g).unwrap();
        json.as_object_mut().unwrap().remove("links");
        let back: ProductGraph = serde_json::from_value(json).unwrap();
        assert!(back.links.is_empty());
    }
}
