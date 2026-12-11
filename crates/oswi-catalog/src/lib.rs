use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

const BUILTIN: &str = include_str!("../../../assets/catalog/components.json");
const MATERIALS: &str = include_str!("../../../assets/catalog/materials.json");

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Form {
    Sheet,
    Board,
    Filament,
    Hardware,
    Supply,
}

impl Form {
    pub fn is_stock(self) -> bool {
        matches!(self, Form::Sheet | Form::Board | Form::Filament)
    }
}

/// What a material behaves like, which decides how it is cut and joined.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Family {
    #[default]
    Wood,
    Metal,
    Plastic,
    Textile,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Material {
    pub id: String,
    pub name: String,
    pub form: Form,
    #[serde(default)]
    pub family: Family,
    pub description: String,
    pub color: String,
    #[serde(default)]
    pub thickness_mm: Option<f32>,
    #[serde(default)]
    pub width_mm: Option<f32>,
    #[serde(default)]
    pub length_mm: Option<f32>,
    #[serde(default)]
    pub drilling: Option<Drilling>,
    #[serde(default)]
    pub density_kg_m3: Option<f32>,
    /// For hollow profiles, whose weight depends on a wall the drawing does not show.
    #[serde(default)]
    pub kg_per_m: Option<f32>,
    #[serde(default)]
    pub density_source: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum FastenerKind {
    Screw,
    Dowel,
    Bolt,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Drilling {
    pub kind: FastenerKind,
    pub diameter_mm: f32,
    pub hole_mm: f32,
    #[serde(default)]
    pub clearance_mm: Option<f32>,
    #[serde(default)]
    pub countersink_mm: Option<f32>,
    #[serde(default)]
    pub sources: Vec<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PinKind {
    PowerIn,
    PowerOut,
    Ground,
    DigitalIo,
    DigitalIn,
    DigitalOut,
    AnalogIn,
    MotorOut,
    MotorTerminal,
    Passive,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Pin {
    pub name: String,
    pub kind: PinKind,
    pub position: [f32; 3],
    #[serde(default)]
    pub voltage: Option<f32>,
    #[serde(default)]
    pub max_voltage: Option<f32>,
    #[serde(default)]
    pub required: bool,
    #[serde(default)]
    pub functions: Vec<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Shape {
    Box,
    Cylinder,
    /// A hanging cloth: size is [length, depth of the curve, width].
    Sling,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Primitive {
    pub shape: Shape,
    pub size: [f32; 3],
    pub position: [f32; 3],
    #[serde(default)]
    pub rotation: [f32; 3],
    pub color: String,
    #[serde(default)]
    pub metal: bool,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Verification {
    Unverified,
    DatasheetChecked,
    PhysicallyMeasured,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Component {
    pub id: String,
    pub name: String,
    pub manufacturer: String,
    pub category: String,
    pub description: String,
    /// English description and name, used only by `search` so agents can query in English.
    #[serde(default)]
    pub keywords: String,
    pub dimensions_mm: [f32; 3],
    #[serde(default)]
    pub pins: Vec<Pin>,
    #[serde(default)]
    pub protocols: Vec<String>,
    #[serde(default)]
    pub i2c_address: Option<u8>,
    #[serde(default)]
    pub supply_current_ma: Option<f32>,
    #[serde(default)]
    pub usb_powered: bool,
    #[serde(default)]
    pub fqbn: Option<String>,
    pub verification: Verification,
    #[serde(default)]
    pub references: Vec<String>,
    pub geometry: Vec<Primitive>,
}

impl Component {
    pub fn pin(&self, name: &str) -> Option<&Pin> {
        self.pins.iter().find(|p| p.name.eq_ignore_ascii_case(name))
    }
}

#[derive(Debug, thiserror::Error)]
pub enum CatalogError {
    #[error("catalog JSON is invalid: {0}")]
    Parse(#[from] serde_json::Error),
    #[error("duplicate component id `{0}`")]
    DuplicateComponent(String),
    #[error("component `{component}` has duplicate pin `{pin}`")]
    DuplicatePin { component: String, pin: String },
    #[error("component `{0}` has a non-positive dimension")]
    BadDimension(String),
}

#[derive(Debug, Clone)]
pub struct Catalog {
    components: Vec<Component>,
    materials: Vec<Material>,
    index: HashMap<String, usize>,
}

impl Catalog {
    pub fn builtin() -> Result<Self, CatalogError> {
        Self::from_json(BUILTIN)
    }

    pub fn from_json(json: &str) -> Result<Self, CatalogError> {
        let components: Vec<Component> = serde_json::from_str(json)?;
        let mut index = HashMap::new();
        for (i, c) in components.iter().enumerate() {
            if c.dimensions_mm.iter().any(|d| *d <= 0.0) {
                return Err(CatalogError::BadDimension(c.id.clone()));
            }
            let mut names = HashSet::new();
            for p in &c.pins {
                if !names.insert(p.name.to_ascii_lowercase()) {
                    return Err(CatalogError::DuplicatePin {
                        component: c.id.clone(),
                        pin: p.name.clone(),
                    });
                }
            }
            if index.insert(c.id.clone(), i).is_some() {
                return Err(CatalogError::DuplicateComponent(c.id.clone()));
            }
        }
        Ok(Self { materials: serde_json::from_str(MATERIALS)?, components, index })
    }

    pub fn material(&self, id: &str) -> Option<&Material> {
        self.materials.iter().find(|m| m.id == id)
    }

    pub fn materials(&self) -> &[Material] {
        &self.materials
    }

    pub fn get(&self, id: &str) -> Option<&Component> {
        self.index.get(id).map(|i| &self.components[*i])
    }

    pub fn all(&self) -> &[Component] {
        &self.components
    }

    pub fn search(&self, query: &str) -> Vec<&Component> {
        let terms: Vec<String> = query.split_whitespace().map(str::to_lowercase).collect();
        let mut scored: Vec<(usize, &Component)> = self
            .components
            .iter()
            .filter_map(|c| {
                let hay = format!("{} {} {} {} {}", c.id, c.name, c.category, c.description, c.keywords).to_lowercase();
                let score = terms.iter().filter(|t| hay.contains(t.as_str())).count();
                (terms.is_empty() || score > 0).then_some((score, c))
            })
            .collect();
        scored.sort_by_key(|a| std::cmp::Reverse(a.0));
        scored.into_iter().map(|(_, c)| c).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builtin_catalog_is_valid() {
        let catalog = Catalog::builtin().unwrap();
        assert!(catalog.all().len() >= 10);
        assert!(catalog.get("esp32-devkitc").is_some());
    }

    #[test]
    fn search_ranks_matches() {
        let catalog = Catalog::builtin().unwrap();
        assert_eq!(catalog.search("ultrasonic distance")[0].id, "hc-sr04");
    }

    #[test]
    fn search_finds_english_and_spanish_queries() {
        let catalog = Catalog::builtin().unwrap();
        for (query, id) in [
            ("accelerometer gyroscope", "mpu6050"),
            ("pressure", "bme280"),
            ("sound", "buzzer"),
            ("h-bridge", "tb6612fng"),
            ("temperature humidity", "bme280"),
            ("charger lithium", "lipo-battery"),
            ("sensor ultrasónico", "hc-sr04"),
        ] {
            let ids: Vec<_> = catalog.search(query).iter().map(|c| c.id.as_str()).collect();
            assert!(ids.contains(&id), "`{query}` should find {id}, got {ids:?}");
        }
    }

    #[test]
    fn material_names_are_spanish() {
        let english = ["board", "post", "plywood", "pine", "birch", "filament", "screw", "dowel", "grommet", "centre", "glue", "sandpaper", "polyurethane", "tube", "sheet", "brace", "hinge", "cabinet", "bolt", "nuts", "washers", "file", "thread", "polyester", "cotton", "canvas", "fabric", "rope", "webbing", "acrylic", "aluminium", "steel", "square", "round", "flat", "bar", "heavy", "set", "wood"];
        let catalog = Catalog::builtin().unwrap();
        for m in catalog.materials() {
            let name = m.name.to_lowercase();
            let found: Vec<_> = name.split(|c: char| !c.is_alphanumeric()).filter(|w| english.contains(w)).collect();
            assert!(found.is_empty(), "{} ({}) still has English words {found:?}", m.id, m.name);
        }
    }

    #[test]
    fn rejects_duplicate_ids() {
        let one = r##"{"id":"a","name":"a","manufacturer":"a","category":"a","description":"a","dimensions_mm":[1,1,1],"verification":"unverified","geometry":[]}"##;
        let err = Catalog::from_json(&format!("[{one},{one}]")).unwrap_err();
        assert!(matches!(err, CatalogError::DuplicateComponent(_)));
    }
}
