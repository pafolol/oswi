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

struct Shelf {
    y: f32,
    height: f32,
    used: f32,
}

#[derive(Default)]
struct Sheet {
    shelves: Vec<Shelf>,
    placements: Vec<Placement>,
}

impl Sheet {
    fn place(&mut self, part: &str, label: &str, length: f32, width: f32, stock: (f32, f32)) -> bool {
        let (stock_length, stock_width) = stock;
        let orientations = [(length, width), (width, length)];
        for (l, w) in orientations {
            if let Some(shelf) = self.shelves.iter_mut().find(|s| w <= s.height && s.used + l <= stock_length) {
                self.placements.push(Placement { part: part.into(), label: label.into(), x: shelf.used, y: shelf.y, length: l, width: w });
                shelf.used += l + KERF_MM;
                return true;
            }
        }
        let y = self.shelves.last().map_or(0.0, |s| s.y + s.height + KERF_MM);
        for (l, w) in orientations {
            if l <= stock_length && y + w <= stock_width {
                self.placements.push(Placement { part: part.into(), label: label.into(), x: 0.0, y, length: l, width: w });
                self.shelves.push(Shelf { y, height: w, used: l + KERF_MM });
                return true;
            }
        }
        false
    }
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
        let mut sheets: Vec<Sheet> = Vec::new();
        let mut wanted: Vec<(&str, &str, f32, f32)> = items
            .iter()
            .flat_map(|c| c.parts.iter().map(|p| (p.as_str(), c.label.as_str(), c.length_mm, c.width_mm)))
            .collect();
        wanted.sort_by(|a, b| b.3.total_cmp(&a.3).then(b.2.total_cmp(&a.2)));
        let mut used = 0.0;
        for (part, label, length, width) in wanted {
            let (length, width) = match material.form {
                Form::Board => (length, entry.width_mm),
                _ => (length, width),
            };
            if sheets.iter_mut().any(|s| s.place(part, label, length, width, size)) {
                used += length * width;
                continue;
            }
            let mut fresh = Sheet::default();
            if fresh.place(part, label, length, width, size) {
                used += length * width;
                sheets.push(fresh);
            } else {
                entry.too_big.push(part.to_owned());
            }
        }
        if !sheets.is_empty() {
            entry.used_percent = (used / (sheets.len() as f32 * size.0 * size.1) * 100.0).round();
        }
        entry.pieces = sheets.into_iter().map(|s| Piece { placements: s.placements }).collect();
        stock.push(entry);
    }
    (cuts, stock)
}
