use oswi_core::fabrication::SolidShape;
use crate::made_parts;
use oswi_catalog::{Catalog, Form, Material, Shape};
use oswi_core::graph::Part;
use oswi_core::ProductGraph;
use serde::Serialize;

pub const KERF_MM: f32 = 3.0;
const PLA_G_PER_CM3: f32 = 1.24;
const PETG_G_PER_CM3: f32 = 1.27;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct CutItem {
    pub label: String,
    pub material: String,
    pub material_name: String,
    pub quantity: usize,
    pub length_mm: f32,
    pub width_mm: f32,
    pub thickness_mm: f32,
    pub holes: usize,
    pub name: String,
    pub parts: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Placement {
    pub part: String,
    pub label: String,
    pub x: f32,
    pub y: f32,
    pub length: f32,
    pub width: f32,
}

#[derive(Debug, Clone, Serialize)]
pub struct Piece {
    pub placements: Vec<Placement>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Stock {
    pub material: String,
    pub name: String,
    pub form: Form,
    pub length_mm: f32,
    pub width_mm: f32,
    pub pieces: Vec<Piece>,
    pub used_percent: f32,
    pub too_big: Vec<String>,
    pub grams: Option<f32>,
}

impl Stock {
    pub fn units(&self) -> u32 {
        match self.grams {
            Some(g) => (g / 1000.0).ceil().max(1.0) as u32,
            None => self.pieces.len() as u32,
        }
    }
}

pub fn dimensions(part: &Part, material: &Material) -> [f32; 3] {
    let size = part.resolved.as_ref().map_or([0.0; 3], |r| r.size);
    let mut sorted = size;
    sorted.sort_by(|a, b| b.total_cmp(a));
    if part.solid.as_ref().is_some_and(|s| s.shape == SolidShape::Sling) {
        let [length, sag, width] = size;
        let along = (length + 8.0 * sag * sag / (3.0 * length.max(1.0))).round();
        return [along, width, material.thickness_mm.unwrap_or(1.0)];
    }
    if part.solid.as_ref().is_some_and(|s| s.shape == SolidShape::Sweep) {
        // A swept strap is cut as a strip: centre-line length x the width that wraps the profile.
        if let Some((resolved, section)) = part.resolved.as_ref().and_then(|r| Some((r, r.section.as_ref()?))) {
            return [oswi_core::fabrication::path_length(&resolved.path, resolved.smooth), section.perimeter(), material.thickness_mm.unwrap_or(section.thickness)];
        }
    }
    match (material.form, material.thickness_mm) {
        (Form::Sheet, Some(t)) => {
            let mut rest = size.to_vec();
            let at = (0..3).min_by(|&a, &b| (size[a] - t).abs().total_cmp(&(size[b] - t).abs())).unwrap_or(2);
            let thickness = rest.remove(at);
            [rest[0].max(rest[1]), rest[0].min(rest[1]), thickness]
        }
        _ => sorted,
    }
}

fn volume_cm3(part: &Part) -> f32 {
    let Some(resolved) = &part.resolved else { return 0.0 };
    let [x, y, z] = resolved.size;
    let round = part.custom.as_ref().is_some_and(|c| c.shape == Shape::Cylinder);
    let full = if round {
        std::f32::consts::FRAC_PI_4 * x * x * y
    } else if resolved.profile.len() >= 3 {
        let points = &resolved.profile;
        let doubled: f32 = (0..points.len())
            .map(|i| {
                let (a, b) = (points[i], points[(i + 1) % points.len()]);
                a[0] * b[1] - b[0] * a[1]
            })
            .sum();
        doubled.abs() / 2.0 * z
    } else {
        x * y * z
    };
    full / 1000.0
}

#[derive(Clone, Copy)]
struct Rect {
    x: f32,
    y: f32,
    w: f32,
    h: f32,
}

type Wanted<'a> = (&'a str, &'a str, f32, f32);

struct Sheet {
    free: Vec<Rect>,
    placements: Vec<Placement>,
}

impl Sheet {
    fn new((length, width): (f32, f32)) -> Self {
        Sheet { free: vec![Rect { x: 0.0, y: 0.0, w: length + KERF_MM, h: width + KERF_MM }], placements: Vec::new() }
    }

    fn fit(&self, length: f32, width: f32) -> Option<(f32, f32, Rect, bool)> {
        let mut best: Option<(f32, f32, Rect, bool)> = None;
        for free in &self.free {
            for turned in [false, true] {
                let (l, w) = if turned { (width, length) } else { (length, width) };
                let (dx, dy) = (free.w - l - KERF_MM, free.h - w - KERF_MM);
                if dx < -0.01 || dy < -0.01 {
                    continue;
                }
                let score = (dx.min(dy), dx.max(dy));
                if best.as_ref().is_none_or(|b| score < (b.0, b.1)) {
                    best = Some((score.0, score.1, *free, turned));
                }
            }
        }
        best
    }

    fn place(&mut self, (part, label, length, width): Wanted) -> bool {
        let Some((_, _, at, turned)) = self.fit(length, width) else { return false };
        let (l, w) = if turned { (width, length) } else { (length, width) };
        let used = Rect { x: at.x, y: at.y, w: l + KERF_MM, h: w + KERF_MM };
        self.placements.push(Placement { part: part.into(), label: label.into(), x: used.x, y: used.y, length: l, width: w });
        let mut free = Vec::new();
        for f in self.free.drain(..) {
            let apart = used.x >= f.x + f.w || used.x + used.w <= f.x || used.y >= f.y + f.h || used.y + used.h <= f.y;
            if apart {
                free.push(f);
                continue;
            }
            if used.x > f.x {
                free.push(Rect { w: used.x - f.x, ..f });
            }
            if used.x + used.w < f.x + f.w {
                free.push(Rect { x: used.x + used.w, w: f.x + f.w - used.x - used.w, ..f });
            }
            if used.y > f.y {
                free.push(Rect { h: used.y - f.y, ..f });
            }
            if used.y + used.h < f.y + f.h {
                free.push(Rect { y: used.y + used.h, h: f.y + f.h - used.y - used.h, ..f });
            }
        }
        let inside = |a: &Rect, b: &Rect| a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
        self.free = free
            .iter()
            .enumerate()
            .filter(|(i, a)| !free.iter().enumerate().any(|(j, b)| *i != j && inside(a, b) && (!inside(b, a) || j < *i)))
            .map(|(_, r)| *r)
            .collect();
        true
    }
}

fn pack<'a>(wanted: &[Wanted<'a>], size: (f32, f32)) -> (Vec<Sheet>, Vec<&'a str>) {
    let mut sheets: Vec<Sheet> = Vec::new();
    let mut too_big = Vec::new();
    for &item in wanted {
        if sheets.iter_mut().any(|s| s.place(item)) {
            continue;
        }
        let mut fresh = Sheet::new(size);
        if fresh.place(item) {
            sheets.push(fresh);
        } else {
            too_big.push(item.0);
        }
    }
    (sheets, too_big)
}

fn best_layout<'a>(wanted: &mut [Wanted<'a>], size: (f32, f32)) -> (Vec<Sheet>, Vec<&'a str>) {
    let orders: [fn(&Wanted) -> f32; 4] = [|w| w.2 * w.3, |w| w.2.max(w.3), |w| w.3, |w| w.2 + w.3];
    let mut best: Option<(Vec<Sheet>, Vec<&'a str>)> = None;
    for key in orders {
        wanted.sort_by(|a, b| key(b).total_cmp(&key(a)));
        let found = pack(wanted, size);
        if best.as_ref().is_none_or(|b| found.0.len() < b.0.len()) {
            best = Some(found);
        }
    }
    best.unwrap_or_default()
}

fn shared_name(names: &[&str]) -> String {
    let Some(first) = names.first() else { return String::new() };
    let shared: Vec<&str> = first
        .split_whitespace()
        .filter(|word| names.iter().all(|n| n.split_whitespace().any(|w| w.eq_ignore_ascii_case(word))))
        .collect();
    let text = if shared.is_empty() { (*first).to_owned() } else { shared.join(" ") };
    let mut chars = text.chars();
    chars.next().map(|c| c.to_uppercase().chain(chars).collect()).unwrap_or_default()
}

pub fn plan_stock(graph: &ProductGraph, catalog: &Catalog) -> (Vec<CutItem>, Vec<Stock>) {
    let mut cuts: Vec<CutItem> = Vec::new();
    for (part, material) in made_parts(graph, catalog) {
        let [length, width, thickness] = dimensions(part, material);
        let holes = part.resolved.as_ref().map_or(0, |r| r.holes.len());
        let printed = material.form == Form::Filament;
        let same = cuts.iter_mut().find(|c| {
            !printed
                && c.material == material.id
                && c.length_mm == length
                && c.width_mm == width
                && c.thickness_mm == thickness
                && c.holes == holes
        });
        match same {
            Some(item) => {
                item.quantity += 1;
                item.parts.push(part.id.clone());
            }
            None => cuts.push(CutItem {
                label: String::new(),
                material: material.id.clone(),
                material_name: material.name.clone(),
                quantity: 1,
                length_mm: length,
                width_mm: width,
                thickness_mm: thickness,
                holes,
                name: part.name.clone(),
                parts: vec![part.id.clone()],
            }),
        }
    }
    for cut in cuts.iter_mut().filter(|c| c.quantity > 1) {
        let names: Vec<&str> = cut.parts.iter().filter_map(|id| graph.part(id)).map(|p| p.name.as_str()).collect();
        cut.name = shared_name(&names);
    }
    cuts.sort_by(|a, b| a.material.cmp(&b.material).then((b.length_mm * b.width_mm).total_cmp(&(a.length_mm * a.width_mm))));
    for (i, cut) in cuts.iter_mut().enumerate() {
        let letter = char::from(b'A' + (i % 26) as u8);
        cut.label = if i < 26 { letter.to_string() } else { format!("{letter}{}", i / 26) };
    }

    let mut stock = Vec::new();
    for material in catalog.materials() {
        let items: Vec<&CutItem> = cuts.iter().filter(|c| c.material == material.id).collect();
        if items.is_empty() {
            continue;
        }
        let mut entry = Stock {
            material: material.id.clone(),
            name: material.name.clone(),
            form: material.form,
            length_mm: material.length_mm.unwrap_or(0.0),
            width_mm: material.width_mm.unwrap_or(0.0),
            pieces: Vec::new(),
            used_percent: 0.0,
            too_big: Vec::new(),
            grams: None,
        };
        if material.form == Form::Filament {
            let density = if material.id.contains("petg") { PETG_G_PER_CM3 } else { PLA_G_PER_CM3 };
            let solid: f32 = made_parts(graph, catalog).filter(|(_, m)| m.id == material.id).map(|(p, _)| volume_cm3(p)).sum();
            entry.grams = Some((solid * density).ceil());
            stock.push(entry);
            continue;
        }
        let size = (entry.length_mm, entry.width_mm);
        let mut wanted: Vec<Wanted> = items
            .iter()
            .flat_map(|c| c.parts.iter().map(|p| (p.as_str(), c.label.as_str(), c.length_mm, c.width_mm)))
            .collect();
        if material.form == Form::Board {
            for item in &mut wanted {
                item.3 = entry.width_mm;
            }
        }
        let (sheets, too_big) = best_layout(&mut wanted, size);
        entry.too_big = too_big.into_iter().map(str::to_owned).collect();
        let used: f32 = sheets.iter().flat_map(|s| &s.placements).map(|p| p.length * p.width).sum();
        if !sheets.is_empty() {
            entry.used_percent = (used / (sheets.len() as f32 * size.0 * size.1) * 100.0).round();
        }
        entry.pieces = sheets.into_iter().map(|s| Piece { placements: s.placements }).collect();
        stock.push(entry);
    }
    (cuts, stock)
}
