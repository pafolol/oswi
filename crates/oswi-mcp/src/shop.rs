use oswi_catalog::{Catalog, Verification};
use oswi_core::ProductGraph;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::LazyLock;

const PRICES: &str = include_str!("../../../assets/catalog/prices.json");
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
    sources: Vec<Source>,
}

#[derive(Deserialize)]
struct Source {
    store: String,
    price: f64,
    url: String,
}

static BOOK: LazyLock<Prices> = LazyLock::new(|| serde_json::from_str(PRICES).unwrap_or_default());

#[derive(Debug, Serialize)]
pub struct Store {
    pub store: String,
    pub price: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct Line {
    pub catalog_id: Option<String>,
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
}

#[derive(Debug, Serialize)]
pub struct ShoppingList {
    pub prices_checked_on: String,
    pub currency: &'static str,
    pub total_low: f64,
    pub total_high: f64,
    pub parts_without_price: usize,
    pub lines: Vec<Line>,
}

pub fn shopping_list(graph: &ProductGraph, catalog: &Catalog) -> ShoppingList {
    let mut lines: Vec<Line> = Vec::new();
    for part in &graph.parts {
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
        if component.is_some() {
            for (name, _) in SEARCH {
                if !stores.iter().any(|s| s.store == name) {
                    stores.push(Store { store: name.into(), price: None });
                }
            }
        }
        lines.push(Line {
            catalog_id: component.map(|c| c.id.clone()),
            name: component.map_or_else(|| part.name.clone(), |c| c.name.clone()),
            description: component.map(|c| c.description.clone()).unwrap_or_default(),
            quantity: 1,
            part_ids: vec![part.id.clone()],
            size_mm: part.custom.as_ref().map(|g| g.size),
            price_low: price.map(|p| p.low),
            price_high: price.map(|p| p.high),
            price_seen_in_a_store: price.is_some_and(|p| !p.sources.is_empty()),
            pinout_unverified: component.is_some_and(|c| c.verification == Verification::Unverified && !c.pins.is_empty()),
            stores,
        });
    }
    let total = |pick: fn(&Line) -> Option<f64>| lines.iter().filter_map(|l| pick(l).map(|p| p * l.quantity as f64)).sum();
    ShoppingList {
        prices_checked_on: BOOK.checked.clone(),
        currency: "USD",
        total_low: total(|l| l.price_low),
        total_high: total(|l| l.price_high),
        parts_without_price: lines.iter().filter(|l| l.catalog_id.is_some() && l.price_low.is_none()).count(),
        lines,
    }
}

pub fn store_url(catalog: &Catalog, catalog_id: &str, store: &str) -> Option<String> {
    let component = catalog.get(catalog_id)?;
    let price = BOOK.parts.get(catalog_id);
    if let Some(source) = price.and_then(|p| p.sources.iter().find(|s| s.store == store)) {
        return source.url.starts_with("https://").then(|| source.url.clone());
    }
    let (_, base) = SEARCH.iter().find(|(name, _)| *name == store)?;
    let query = price.map_or(component.name.as_str(), |p| p.search.as_str());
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
}
