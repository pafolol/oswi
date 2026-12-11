//! Estimates computed from the drawing: weight, tipping and what draws power.
//! They use only figures with a published source; anything else is listed as unknown.

use oswi_catalog::{Catalog, Material};
use oswi_core::fabrication::{Resolved, SolidShape, path_length, path_samples};
use oswi_core::graph::{Part, ProductGraph};
use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct Simulation {
    pub weight: Weight,
    pub stability: Option<Stability>,
    pub consumers: Vec<Consumer>,
}

#[derive(Debug, Serialize)]
pub struct Weight {
    pub total_kg: f32,
    pub counted: usize,
    pub heaviest: Vec<Weighed>,
    /// Parts left out because there is no published figure for them.
    pub unknown: Vec<String>,
    pub sources: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct Weighed {
    pub name: String,
    pub kg: f32,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct Stability {
    pub height_mm: f32,
    pub centre_height_mm: f32,
    /// How far it can lean before it falls over on its own.
    pub tilt_degrees: f32,
    /// Horizontal push at the very top that would tip it, in kilograms of force.
    pub push_kg: f32,
}

#[derive(Debug, Serialize)]
pub struct Consumer {
    pub id: String,
    pub name: String,
    pub milliamps: Option<f32>,
}

const DRAWS_POWER: [&str; 17] = [
    "microcontroller", "distance_sensor", "motor_driver", "motor", "servo", "display", "imu", "led", "environment_sensor",
    "temperature_sensor", "gnss_receiver", "light_sensor", "audio_sensor", "gas_sensor", "motion_sensor", "rfid_reader", "actuator",
];

pub fn simulate(graph: &ProductGraph, catalog: &Catalog) -> Simulation {
    let mut masses: Vec<(String, f32, [f32; 3])> = Vec::new();
    let mut unknown = Vec::new();
    let mut sources = Vec::new();
    let mut footprint = Vec::new();
    let mut hangs = false;

    for part in &graph.parts {
        let (Some(solid), Some(shape)) = (&part.solid, &part.resolved) else {
            if !part.bought.as_ref().is_some_and(|b| b.owned) {
                unknown.push(part.name.clone());
            }
            continue;
        };
        hangs |= solid.shape == SolidShape::Sling;
        footprint.extend(corners(solid.shape, solid.rotation, shape));
        let material = catalog.material(&solid.material);
        match material.and_then(|m| mass_of(m, solid.shape, shape).map(|kg| (m, kg))) {
            Some((material, (kg, centre))) => {
                masses.push((part.name.clone(), kg, placed(solid.rotation, shape.position, centre)));
                if let Some(source) = &material.density_source {
                    if !sources.contains(source) {
                        sources.push(source.clone());
                    }
                }
            }
            None => unknown.push(part.name.clone()),
        }
    }

    let total: f32 = masses.iter().map(|m| m.1).sum();
    let solids = graph.parts.iter().filter(|p| p.solid.is_some()).count();
    // Tipping only means something for a thing that stands on the floor and whose weight we mostly know.
    let owned = graph.parts.iter().any(|p| p.bought.as_ref().is_some_and(|b| b.owned));
    let stability = (!hangs && !owned && total > 0.0 && masses.len() * 10 >= solids * 9).then(|| stability(&masses, &footprint)).flatten();

    let mut heaviest: Vec<Weighed> = masses.iter().map(|(name, kg, _)| Weighed { name: name.clone(), kg: *kg }).collect();
    heaviest.sort_by(|a, b| b.kg.total_cmp(&a.kg));
    heaviest.truncate(5);

    Simulation {
        weight: Weight { total_kg: total, counted: masses.len(), heaviest, unknown, sources },
        stability,
        consumers: graph.parts.iter().filter_map(|p| consumer(p, catalog)).collect(),
    }
}

fn consumer(part: &Part, catalog: &Catalog) -> Option<Consumer> {
    let milliamps = match part.catalog_id.as_deref().and_then(|id| catalog.get(id)) {
        Some(component) => {
            if !DRAWS_POWER.contains(&component.category.as_str()) {
                return None;
            }
            component.supply_current_ma
        }
        None => {
            part.bought.as_ref().filter(|b| !b.owned)?;
            if !is_electric(&part.name) {
                return None;
            }
            None
        }
    };
    Some(Consumer { id: part.id.clone(), name: part.name.clone(), milliamps })
}

/// A bought thing draws power when it is the thing itself, not a screw or a cover named after it.
fn is_electric(name: &str) -> bool {
    const STARTS: [&str; 9] = ["motor", "bomba", "ventilador", "controlador", "tira led", "luz", "lámpara", "reflector", "foco"];
    let name = name.to_lowercase();
    STARTS.iter().any(|w| name.starts_with(w))
}

/// Mass in kg and where its middle is, in the part's own coordinates.
fn mass_of(material: &Material, shape: SolidShape, r: &Resolved) -> Option<(f32, [f32; 3])> {
    let [x, y, z] = r.size;
    let middle = [0.0, y / 2.0, 0.0];
    if let Some(per_metre) = material.kg_per_m {
        let length = if shape == SolidShape::Sweep { path_length(&r.path, r.smooth) } else { x.max(y).max(z) };
        return Some((per_metre * length / 1000.0, middle));
    }
    let density = material.density_kg_m3?;
    let (volume, centre) = match shape {
        // Approximations (the CAD report has the exact volume): section area x centre-line length,
        // with the centre of mass at the length-weighted middle of the path.
        SolidShape::Sweep => {
            let area = r.section.as_ref()?.area();
            let points = path_samples(&r.path, r.smooth);
            let (mut length, mut sum) = (0.0, [0.0_f32; 3]);
            for w in points.windows(2) {
                let l = (0..3).map(|k| (w[1][k] - w[0][k]).powi(2)).sum::<f32>().sqrt();
                length += l;
                for k in 0..3 {
                    sum[k] += l * (w[0][k] + w[1][k]) / 2.0;
                }
            }
            if length <= 0.0 {
                return None;
            }
            (area * length, sum.map(|v| v / length))
        }
        // Prismatoid between neighbouring sections: h/3 x (A1 + A2 + sqrt(A1 A2)), a good fit for smooth tapers.
        SolidShape::Loft => {
            let (mut volume, mut sum) = (0.0, [0.0_f32; 3]);
            for w in r.sections.windows(2) {
                let (a, b) = (w[0].area(), w[1].area());
                let slab = (w[1].height - w[0].height) / 3.0 * (a + b + (a * b).sqrt());
                volume += slab;
                sum[0] += slab * (w[0].offset[0] + w[1].offset[0]) / 2.0;
                sum[1] += slab * (w[0].height + w[1].height) / 2.0;
                sum[2] += slab * (w[0].offset[1] + w[1].offset[1]) / 2.0;
            }
            if volume <= 0.0 {
                return None;
            }
            (volume, sum.map(|v| v / volume))
        }
        SolidShape::Box => (x * y * z, middle),
        SolidShape::Cylinder => (std::f32::consts::FRAC_PI_4 * x * x * y, middle),
        SolidShape::Extrusion => {
            let (area, [cx, cy]) = polygon(&r.profile)?;
            (area * z, [cx, cy, 0.0])
        }
        SolidShape::Revolve => {
            let (area, [cx, cy]) = polygon(&r.profile)?;
            (area * 2.0 * std::f32::consts::PI * cx, [0.0, cy, 0.0])
        }
        SolidShape::Shell => {
            let w = r.wall?;
            (x * y * z - (x - 2.0 * w).max(0.0) * (y - w).max(0.0) * (z - 2.0 * w).max(0.0), middle)
        }
        SolidShape::Sling => return None,
    };
    Some((density * volume / 1e9, centre))
}

fn polygon(points: &[[f32; 2]]) -> Option<(f32, [f32; 2])> {
    let (mut twice, mut cx, mut cy) = (0.0, 0.0, 0.0);
    for (i, a) in points.iter().enumerate() {
        let b = points[(i + 1) % points.len()];
        let cross = a[0] * b[1] - b[0] * a[1];
        twice += cross;
        cx += (a[0] + b[0]) * cross;
        cy += (a[1] + b[1]) * cross;
    }
    (twice.abs() > 1.0).then(|| (twice.abs() / 2.0, [cx / (3.0 * twice), cy / (3.0 * twice)]))
}

/// Same turn order as the CAD worker: about z, then y, then x, then moved into place.
fn placed(rotation: [f32; 3], position: [f32; 3], local: [f32; 3]) -> [f32; 3] {
    let [mut x, mut y, mut z] = local;
    let [rx, ry, rz] = rotation.map(f32::to_radians);
    (x, y) = (x * rz.cos() - y * rz.sin(), x * rz.sin() + y * rz.cos());
    (z, x) = (z * ry.cos() - x * ry.sin(), z * ry.sin() + x * ry.cos());
    (y, z) = (y * rx.cos() - z * rx.sin(), y * rx.sin() + z * rx.cos());
    [x + position[0], y + position[1], z + position[2]]
}

fn corners(shape: SolidShape, rotation: [f32; 3], r: &Resolved) -> Vec<[f32; 3]> {
    let [x, y, z] = r.size;
    let outline: Vec<[f32; 3]> = match shape {
        SolidShape::Extrusion => r.profile.iter().flat_map(|p| [-z / 2.0, z / 2.0].map(|d| [p[0], p[1], d])).collect(),
        _ => [-x / 2.0, x / 2.0].into_iter().flat_map(|a| [0.0, y].into_iter().flat_map(move |b| [-z / 2.0, z / 2.0].map(|c| [a, b, c]))).collect(),
    };
    outline.into_iter().map(|c| placed(rotation, r.position, c)).collect()
}

fn stability(masses: &[(String, f32, [f32; 3])], corners: &[[f32; 3]]) -> Option<Stability> {
    let floor = corners.iter().map(|c| c[1]).fold(f32::MAX, f32::min);
    let top = corners.iter().map(|c| c[1]).fold(f32::MIN, f32::max);
    let base = hull(corners.iter().filter(|c| c[1] - floor < 5.0).map(|c| [c[0], c[2]]).collect());
    if base.len() < 3 {
        return None;
    }
    let total: f32 = masses.iter().map(|m| m.1).sum();
    let centre = [0, 1, 2].map(|i| masses.iter().map(|m| m.1 * m.2[i]).sum::<f32>() / total);
    let height = top - floor;
    let rise = centre[1] - floor;
    // Distance from the point under the centre of mass to the nearest edge of the footprint; negative means outside.
    let margin = (0..base.len())
        .map(|i| {
            let (a, b) = (base[i], base[(i + 1) % base.len()]);
            let (dx, dz) = (b[0] - a[0], b[1] - a[1]);
            (dx * (centre[2] - a[1]) - dz * (centre[0] - a[0])) / dx.hypot(dz)
        })
        .fold(f32::MAX, f32::min);
    (margin > 0.0 && rise > 0.0 && height > 0.0).then(|| Stability {
        height_mm: height,
        centre_height_mm: rise,
        tilt_degrees: (margin / rise).atan().to_degrees(),
        push_kg: total * margin / height,
    })
}

/// Convex outline of points, counter-clockwise.
fn hull(mut points: Vec<[f32; 2]>) -> Vec<[f32; 2]> {
    points.sort_by(|a, b| a[0].total_cmp(&b[0]).then(a[1].total_cmp(&b[1])));
    points.dedup_by(|a, b| (a[0] - b[0]).abs() < 0.5 && (a[1] - b[1]).abs() < 0.5);
    if points.len() < 3 {
        return points;
    }
    let turn = |o: [f32; 2], a: [f32; 2], b: [f32; 2]| (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    let half = |source: &mut dyn Iterator<Item = [f32; 2]>| {
        let mut out: Vec<[f32; 2]> = Vec::new();
        for p in source {
            while out.len() > 1 && turn(out[out.len() - 2], out[out.len() - 1], p) <= 0.0 {
                out.pop();
            }
            out.push(p);
        }
        out.pop();
        out
    };
    let mut lower = half(&mut points.iter().copied());
    lower.extend(half(&mut points.iter().rev().copied()));
    lower
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests::solid;
    use oswi_core::Patch;

    #[test]
    fn a_block_of_plywood_weighs_and_tips_as_the_geometry_says() {
        let catalog = Catalog::builtin().unwrap();
        let mut graph = ProductGraph::default();
        graph.apply(&catalog, Patch::AddSolid { name: "Bloque".into(), solid: solid(["200", "1000", "400"], ["0", "0", "0"]) }).unwrap();
        let result = simulate(&graph, &catalog);
        assert!((result.weight.total_kg - 54.4).abs() < 0.1, "{result:?}");
        let stability = result.stability.unwrap();
        assert!((stability.tilt_degrees - 11.31).abs() < 0.1, "{stability:?}");
        assert!((stability.push_kg - 5.44).abs() < 0.05, "{stability:?}");
    }

    #[test]
    fn screws_for_a_motor_do_not_draw_power() {
        assert!(is_electric("Motor de limpiaparabrisas 12 V"));
        assert!(!is_electric("3 tornillos del motor"));
        assert!(!is_electric("Tapa de lluvia del motor"));
    }

    #[test]
    fn a_quarter_turn_swaps_height_for_width() {
        let turned = placed([0.0, 0.0, 90.0], [0.0; 3], [0.0, 100.0, 0.0]);
        assert!((turned[0] + 100.0).abs() < 0.01 && turned[1].abs() < 0.01, "{turned:?}");
    }
}
