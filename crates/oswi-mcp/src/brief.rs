//! Compact descriptions for agents. Claude Code hides any tool result over about 50 KB in a file
//! the agents are not allowed to open, so a large design has to be described briefly.

use oswi_core::graph::Part;
use serde_json::{Map, Value, json};

fn rounded(values: [f32; 3]) -> [f64; 3] {
    values.map(|v| (f64::from(v) * 10.0).round() / 10.0)
}

pub fn part(part: &Part) -> Value {
    let mut out = Map::new();
    let mut put = |key: &str, value: Value| {
        out.insert(key.to_owned(), value);
    };
    put("id", json!(part.id));
    put("name", json!(part.name));
    put("position", json!(rounded(part.position)));
    if part.rotation != [0.0; 3] {
        put("rotation", json!(rounded(part.rotation)));
    }
    if let Some(id) = &part.catalog_id {
        put("catalog_id", json!(id));
    }
    if let Some(custom) = &part.custom {
        if part.solid.is_none() {
            put("shape", json!(custom.shape));
            put("size", json!(rounded(custom.size)));
        }
    }
    if let Some(solid) = &part.solid {
        put("shape", json!(solid.shape));
        put("material", json!(solid.material));
        if let Some(resolved) = &part.resolved {
            put("size", json!(rounded(resolved.size)));
            let holes: Vec<String> = resolved
                .holes
                .iter()
                .map(|h| {
                    let depth = h.depth.map_or_else(|| "through".to_owned(), |d| format!("{d:.1} deep"));
                    let [x, y, z] = rounded(h.position);
                    format!("{:?} d{:.1} {depth} at [{x},{y},{z}] {}", h.axis, h.diameter, h.purpose)
                })
                .collect();
            if !holes.is_empty() {
                put("holes", json!(holes));
            }
        }
        let used: Vec<&str> = solid.size.iter().chain(&solid.position).map(|e| e.0.as_str()).filter(|e| e.parse::<f64>().is_err()).collect();
        if !used.is_empty() {
            put("formulas", json!({ "size": solid.size, "position": solid.position }));
        }
    }
    if let Some(bought) = &part.bought {
        put("bought", json!(bought));
    }
    if let Some(model) = &part.model {
        put("model", json!(model));
    }
    Value::Object(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use oswi_core::graph::Part;

    #[test]
    fn a_part_is_described_without_repeating_itself() {
        let full: Part = serde_json::from_value(json!({
            "id": "M1", "name": "Tapa", "catalog_id": null, "custom": null, "position": [0, 10, 0], "rotation": [0, 0, 0],
            "solid": { "shape": "box", "material": "plywood-18", "size": ["width", "18", "200"], "position": ["0", "10", "0"] },
            "resolved": { "size": [400, 18, 200], "position": [0, 10, 0], "holes": [{ "axis": "y", "position": [1, 0, 2], "diameter": 6, "depth": null, "purpose": "perno" }] }
        }))
        .unwrap();
        let brief = part(&full);
        assert_eq!(brief["size"], json!([400.0, 18.0, 200.0]));
        assert_eq!(brief["formulas"]["size"][0], "width");
        assert_eq!(brief["holes"][0], "Y d6.0 through at [1,0,2] perno");
        assert!(brief.get("rotation").is_none() && brief.get("resolved").is_none());
    }
}
