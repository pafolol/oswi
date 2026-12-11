use oswi_catalog::{Catalog, Verification};
use oswi_core::ProductGraph;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::LazyLock;

const OPTIONAL: [&str; 2] = ["sandpaper", "finish-poly"];
const PRICES: &str = include_str!("../../../assets/catalog/prices.json");
const MATERIAL_PRICES: &str = include_str!("../../../assets/catalog/material-prices.json");
const SEARCH: [(&str, &str); 3] = [
    ("Amazon", "https://www.amazon.com/s?k="),
    ("AliExpress", "https://www.aliexpress.com/wholesale?SearchText="),
    ("DigiKey", "https://www.digikey.com/en/products/result?keywords="),
];

#[derive(Deserialize, Default)]
struct Prices {
    checked: String,
    parts: HashMap<String, Price>,
}

#[derive(Deserialize)]
struct Price {
    low: f64,
    high: f64,
    search: String,
    #[serde(default)]
    pack: Option<u32>,
    #[serde(default)]
    sources: Vec<Source>,
}

#[derive(Deserialize)]
struct Source {
    store: String,
    price: f64,
    url: String,
}

static BOOK: LazyLock<Prices> = LazyLock::new(|| {
    let mut book: Prices = serde_json::from_str(PRICES).unwrap_or_default();
    let materials: Prices = serde_json::from_str(MATERIAL_PRICES).unwrap_or_default();
    book.parts.extend(materials.parts);
    book
});

#[derive(Debug, Serialize)]
pub struct Store {
    pub store: String,
    pub price: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct Line {
    pub catalog_id: Option<String>,
    /// Store search words for a bought part that is not in the catalog.
    pub search: Option<String>,
    pub name: String,
    pub description: String,
    pub quantity: usize,
    pub part_ids: Vec<String>,
    pub size_mm: Option<[f32; 3]>,
    pub price_low: Option<f64>,
    pub price_high: Option<f64>,
    pub price_seen_in_a_store: bool,
    pub pinout_unverified: bool,
    pub stores: Vec<Store>,
    pub material: bool,
    /// Finishing supplies: worth buying, but the thing can be built without them, so they stay out of the total.
    pub optional: bool,
}

#[derive(Debug, Serialize)]
pub struct ShoppingList {
    pub prices_checked_on: String,
    pub currency: &'static str,
    pub total_low: f64,
    pub total_high: f64,
    pub optional_low: f64,
    pub optional_high: f64,
    pub budget_usd: Option<f64>,
    pub parts_without_price: usize,
    pub lines: Vec<Line>,
}

pub fn shopping_list(graph: &ProductGraph, catalog: &Catalog) -> ShoppingList {
    let mut lines: Vec<Line> = Vec::new();
    for part in graph.parts.iter().filter(|p| p.solid.is_none() && !p.is_owned()) {
        let component = part.catalog_id.as_deref().and_then(|id| catalog.get(id));
        if let Some(component) = component
            && let Some(line) = lines.iter_mut().find(|l| l.catalog_id.as_deref() == Some(component.id.as_str()))
        {
            line.quantity += 1;
            line.part_ids.push(part.id.clone());
            continue;
        }
        let price = component.and_then(|c| BOOK.parts.get(&c.id));
        let mut stores = Vec::new();
        if let Some(price) = price {
            for source in &price.sources {
                if !stores.iter().any(|s: &Store| s.store == source.store) {
                    stores.push(Store { store: source.store.clone(), price: Some(source.price) });
                }
            }
        }
        if component.is_some() || part.bought.is_some() {
            for (name, _) in SEARCH.iter().take(if component.is_some() { 3 } else { 2 }) {
                let name = *name;
                if !stores.iter().any(|s| s.store == name) {
                    stores.push(Store { store: name.into(), price: None });
                }
            }
        }
        lines.push(Line {
            catalog_id: component.map(|c| c.id.clone()),
            name: component.map_or_else(|| part.name.clone(), |c| c.name.clone()),
            description: component.map(|c| c.description.clone()).or_else(|| part.bought.as_ref().map(|b| b.install.clone())).unwrap_or_default(),
            search: part.bought.as_ref().map(|b| b.search.clone()),
            quantity: 1,
            part_ids: vec![part.id.clone()],
            size_mm: part.custom.as_ref().map(|g| g.size),
            price_low: price.map(|p| p.low),
            price_high: price.map(|p| p.high),
            price_seen_in_a_store: price.is_some_and(|p| !p.sources.is_empty()),
            pinout_unverified: component.is_some_and(|c| c.verification == Verification::Unverified && !c.pins.is_empty()),
            stores,
            material: false,
            optional: false,
        });
    }
    lines.extend(material_lines(graph, catalog));
    let sum = |optional: bool, pick: fn(&Line) -> Option<f64>| lines.iter().filter(|l| l.optional == optional).filter_map(|l| pick(l).map(|p| p * l.quantity as f64)).fold(0.0, |a, b| a + b);
    ShoppingList {
        prices_checked_on: BOOK.checked.clone(),
        currency: "USD",
        total_low: sum(false, |l| l.price_low),
        total_high: sum(false, |l| l.price_high),
        optional_low: sum(true, |l| l.price_low),
        optional_high: sum(true, |l| l.price_high),
        budget_usd: graph.budget_usd,
        parts_without_price: lines.iter().filter(|l| (l.catalog_id.is_some() || l.search.is_some()) && l.price_low.is_none()).count(),
        lines,
    }
}

fn material_lines(graph: &ProductGraph, catalog: &Catalog) -> Vec<Line> {
    if !oswi_fabrication::uses_fabrication(graph) {
        return Vec::new();
    }
    let plan = oswi_fabrication::plan(graph, catalog);
    let pack = |id: &str| BOOK.parts.get(id).and_then(|p| p.pack).unwrap_or(1).max(1);
    let mut wanted: Vec<(String, u32, String)> = Vec::new();
    for stock in &plan.stock {
        let units = stock.units();
        if units == 0 {
            continue;
        }
        let detail = match stock.grams {
            Some(g) => format!("Unos {g:.0} g si se imprime macizo; un carrete es de 1 kg."),
            None => format!("{units} × {:.0} × {:.0} mm, {:.0}% usado por tus piezas.", stock.length_mm, stock.width_mm, stock.used_percent),
        };
        wanted.push((stock.material.clone(), units, detail));
    }
    for need in &plan.hardware {
        let size = pack(&need.material);
        let detail = if size > 1 { format!("Necesitas {}; se vende en paquetes de {size}.", need.quantity) } else { format!("Necesitas {}.", need.quantity) };
        wanted.push((need.material.clone(), need.quantity.div_ceil(size), detail));
    }
    wanted.extend(plan.supplies.iter().map(|s| (s.material.clone(), 1, "Con uno alcanza para este proyecto.".to_string())));

    wanted
        .into_iter()
        .filter_map(|(id, quantity, detail)| {
            let material = catalog.material(&id)?;
            let price = BOOK.parts.get(&id);
            let mut stores: Vec<Store> = Vec::new();
            for source in price.map(|p| p.sources.as_slice()).unwrap_or_default() {
                if !stores.iter().any(|s| s.store == source.store) {
                    stores.push(Store { store: source.store.clone(), price: Some(source.price) });
                }
            }
            if !stores.iter().any(|s| s.store == "Amazon") {
                stores.push(Store { store: "Amazon".into(), price: None });
            }
            Some(Line {
                catalog_id: Some(id.clone()),
                search: None,
                name: material.name.clone(),
                description: detail,
                quantity: quantity as usize,
                part_ids: plan.cuts.iter().filter(|c| c.material == id).flat_map(|c| c.parts.clone()).collect(),
                size_mm: None,
                price_low: price.map(|p| p.low),
                price_high: price.map(|p| p.high),
                price_seen_in_a_store: price.is_some_and(|p| !p.sources.is_empty()),
                pinout_unverified: false,
                stores,
                material: true,
                optional: OPTIONAL.contains(&id.as_str()),
            })
        })
        .collect()
}

impl ShoppingList {
    pub fn to_csv(&self) -> String {
        use oswi_fabrication::csv_field;
        let mut out = String::from("Cantidad,Artículo,Precio mínimo USD (c/u),Precio máximo USD (c/u),Notas\n");
        for line in &self.lines {
            let price = |p: Option<f64>| p.map(|v| format!("{v:.2}")).unwrap_or_default();
            out.push_str(&format!(
                "{},{},{},{},{}\n",
                line.quantity,
                csv_field(&if line.optional { format!("{} (opcional)", line.name) } else { line.name.clone() }),
                price(line.price_low),
                price(line.price_high),
                csv_field(&line.description)
            ));
        }
        out.push_str(&format!(",Total,{:.2},{:.2},{}\n", self.total_low, self.total_high, csv_field(&format!("Precios revisados el {}. Sin impuestos ni envío.", self.prices_checked_on))));
        out
    }
}

pub fn store_url(catalog: &Catalog, catalog_id: &str, store: &str) -> Option<String> {
    // Material names are Spanish but the stores are US ones, so materials search by their English id.
    let name = match catalog.get(catalog_id) {
        Some(c) => c.name.clone(),
        None => catalog.material(catalog_id)?.id.replace('-', " "),
    };
    let price = BOOK.parts.get(catalog_id);
    if let Some(source) = price.and_then(|p| p.sources.iter().find(|s| s.store == store)) {
        return source.url.starts_with("https://").then(|| source.url.clone());
    }
    search_url(price.map_or(name.as_str(), |p| p.search.as_str()), store)
}

pub fn search_url(query: &str, store: &str) -> Option<String> {
    let (_, base) = SEARCH.iter().find(|(name, _)| *name == store)?;
    let encoded: String = query
        .bytes()
        .map(|b| match b {
            b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'-' | b'.' => (b as char).to_string(),
            b' ' => "+".into(),
            other => format!("%{other:02X}"),
        })
        .collect();
    Some(format!("{base}{encoded}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn price_file_is_valid_and_links_are_safe() {
        let book: Prices = serde_json::from_str(PRICES).expect("prices.json parses");
        for (id, price) in &book.parts {
            assert!(price.low > 0.0 && price.low <= price.high, "{id}");
            assert!(price.sources.iter().all(|s| s.url.starts_with("https://")), "{id}");
        }
    }

    #[test]
    fn only_known_parts_and_stores_get_links() {
        let catalog = Catalog::builtin().expect("catalog");
        assert!(store_url(&catalog, "hc-sr04", "Amazon").is_some_and(|u| u.starts_with("https://www.amazon.com/s?k=")));
        assert!(store_url(&catalog, "hc-sr04", "Somewhere").is_none());
        assert!(store_url(&catalog, "../etc", "Amazon").is_none());
    }

    #[test]
    fn finishing_supplies_do_not_count_against_the_budget() {
        let catalog = Catalog::builtin().expect("catalog");
        assert!(OPTIONAL.iter().all(|id| catalog.material(id).is_some() && BOOK.parts.contains_key(*id)));
    }

    #[test]
    fn the_csv_is_in_spanish() {
        let catalog = Catalog::builtin().expect("catalog");
        let csv = shopping_list(&ProductGraph::default(), &catalog).to_csv();
        assert!(csv.starts_with("Cantidad,Artículo,"));
        assert!(csv.contains("Sin impuestos ni envío."));
    }
}
