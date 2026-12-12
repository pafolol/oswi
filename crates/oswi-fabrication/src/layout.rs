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

/// Space left between printed parts on a plate. A layout choice, not a printer figure: the slicer may need
/// more room for a brim or skirt.
pub const PLATE_GAP_MM: f32 = 5.0;

/// A printed part as it lies on the bed: footprint (x, y) and height (z) in its print orientation.
#[derive(Debug, Clone, PartialEq)]
pub struct PlateItem {
    pub part: String,
    pub w: f32,
    pub d: f32,
    pub h: f32,
}

/// Where a part goes on a plate. `x`, `y` is the corner nearest the bed origin; `w`, `d` are the footprint
/// as placed, so they are swapped when `turned` is true (a quarter turn about the vertical axis).
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct PlateSlot {
    pub part: String,
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub d: f32,
    pub turned: bool,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
pub struct PlatePack {
    pub plates: Vec<Vec<PlateSlot>>,
    /// Parts that do not fit the bed in any orientation on the bed plane, or are taller than it.
    pub oversize: Vec<String>,
}

struct Shelf {
    y: f32,
    height: f32,
    x: f32,
}

/// Shelf packing of footprints on one or more beds of `bed` = [x, y, z] mm. Parts may be turned a quarter turn
/// on the bed plane but are never tipped, because the worker already chose the face they lie on.
/// Tallest-footprint first; the first plate, then shelf, that has room wins.
pub fn pack_plates(items: &[PlateItem], bed: [f32; 3]) -> PlatePack {
    let [bx, by, bz] = bed;
    let mut pack = PlatePack::default();
    let mut ordered: Vec<(&PlateItem, f32, f32, bool)> = Vec::new();
    for item in items {
        let fits = |w: f32, d: f32| w <= bx && d <= by;
        // Prefer the orientation with the long side along x: shelves come out shorter.
        let (w, d, turned) = if item.w >= item.d { (item.w, item.d, false) } else { (item.d, item.w, true) };
        let choice = if fits(w, d) {
            Some((w, d, turned))
        } else if fits(d, w) {
            Some((d, w, !turned))
        } else {
            None
        };
        match choice {
            Some((w, d, turned)) if item.h <= bz => ordered.push((item, w, d, turned)),
            _ => pack.oversize.push(item.part.clone()),
        }
    }
    ordered.sort_by(|a, b| b.2.total_cmp(&a.2).then(b.1.total_cmp(&a.1)));
    let mut shelves: Vec<Vec<Shelf>> = Vec::new();
    for (item, w, d, turned) in ordered {
        let mut spot = None;
        'search: for (p, plate) in shelves.iter_mut().enumerate() {
            for shelf in plate.iter_mut() {
                if d <= shelf.height && shelf.x + w <= bx {
                    spot = Some((p, shelf.x, shelf.y));
                    shelf.x += w + PLATE_GAP_MM;
                    break 'search;
                }
            }
            let next = plate.last().map_or(0.0, |s| s.y + s.height + PLATE_GAP_MM);
            if next + d <= by {
                plate.push(Shelf { y: next, height: d, x: w + PLATE_GAP_MM });
                spot = Some((p, 0.0, next));
                break;
            }
        }
        let (p, x, y) = spot.unwrap_or_else(|| {
            shelves.push(vec![Shelf { y: 0.0, height: d, x: w + PLATE_GAP_MM }]);
            pack.plates.push(Vec::new());
            (shelves.len() - 1, 0.0, 0.0)
        });
        while pack.plates.len() < shelves.len() {
            pack.plates.push(Vec::new());
        }
        pack.plates[p].push(PlateSlot { part: item.part.clone(), x, y, w, d, turned });
    }
    pack
}

#[cfg(test)]
mod plate_tests {
    use super::*;

    fn item(part: &str, w: f32, d: f32, h: f32) -> PlateItem {
        PlateItem { part: part.into(), w, d, h }
    }

    fn overlap(a: &PlateSlot, b: &PlateSlot) -> bool {
        a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d
    }

    #[test]
    fn parts_fit_do_not_overlap_and_keep_their_gap() {
        let bed = [220.0, 220.0, 250.0];
        let items: Vec<PlateItem> = (0..14).map(|i| item(&format!("p{i}"), 60.0 + (i % 3) as f32 * 20.0, 40.0 + (i % 4) as f32 * 10.0, 12.0)).collect();
        let pack = pack_plates(&items, bed);
        assert!(pack.oversize.is_empty());
        assert!(pack.plates.len() >= 2, "14 parts of this size cannot share one 220 mm plate");
        let placed: usize = pack.plates.iter().map(Vec::len).sum();
        assert_eq!(placed, items.len(), "every part is on exactly one plate");
        for plate in &pack.plates {
            for (i, a) in plate.iter().enumerate() {
                assert!(a.x >= 0.0 && a.y >= 0.0 && a.x + a.w <= bed[0] + 1e-3 && a.y + a.d <= bed[1] + 1e-3, "{a:?} outside the bed");
                for b in &plate[i + 1..] {
                    assert!(!overlap(a, b), "{a:?} overlaps {b:?}");
                    let apart = a.x + a.w + PLATE_GAP_MM <= b.x + 1e-3 || b.x + b.w + PLATE_GAP_MM <= a.x + 1e-3 || a.y + a.d + PLATE_GAP_MM <= b.y + 1e-3 || b.y + b.d + PLATE_GAP_MM <= a.y + 1e-3;
                    assert!(apart, "{a:?} is closer than the gap to {b:?}");
                }
            }
        }
        for slot in pack.plates.iter().flatten() {
            let original = items.iter().find(|i| i.part == slot.part).unwrap();
            let same = (slot.w - original.w).abs() < 1e-3 && (slot.d - original.d).abs() < 1e-3;
            let swapped = (slot.w - original.d).abs() < 1e-3 && (slot.d - original.w).abs() < 1e-3;
            assert!(if slot.turned { swapped } else { same }, "footprint changed");
        }
    }

    #[test]
    fn a_part_that_only_fits_turned_is_turned() {
        let pack = pack_plates(&[item("long", 100.0, 250.0, 5.0)], [300.0, 120.0, 100.0]);
        assert!(pack.oversize.is_empty());
        let slot = &pack.plates[0][0];
        assert!(slot.turned && slot.w == 250.0 && slot.d == 100.0);
    }

    #[test]
    fn oversize_parts_are_flagged_not_squeezed_in() {
        let pack = pack_plates(&[item("big", 300.0, 50.0, 5.0), item("tall", 20.0, 20.0, 400.0), item("ok", 20.0, 20.0, 5.0)], [220.0, 220.0, 250.0]);
        assert_eq!(pack.oversize, vec!["big".to_string(), "tall".to_string()]);
        assert_eq!(pack.plates.len(), 1);
        assert_eq!(pack.plates[0][0].part, "ok");
    }

    #[test]
    fn nothing_to_print_means_no_plates() {
        assert!(pack_plates(&[], [220.0, 220.0, 250.0]).plates.is_empty());
    }
}
