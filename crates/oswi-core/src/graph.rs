use crate::event::EventPayload;
use crate::fabrication::{self, Axis, Joint, Parameter, Resolved, Solid, SolidShape};
use oswi_catalog::{Catalog, Family, Form, Shape};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Requirement {
    pub id: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Geometry {
    pub shape: Shape,
    pub size: [f32; 3],
    pub color: String,
}

/// Something the user buys ready-made and fits into the product.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Bought {
    pub search: String,
    pub install: String,
    /// The user already has it: drawn so the product makes sense, never bought or built.
    #[serde(default)]
    pub owned: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Part {
    pub id: String,
    pub name: String,
    pub catalog_id: Option<String>,
    pub custom: Option<Geometry>,
    pub position: [f32; 3],
    pub rotation: [f32; 3],
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub solid: Option<Solid>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resolved: Option<Resolved>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bought: Option<Bought>,
    /// Key of a realistic model in the library, used to draw the part.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub struct PinRef {
    pub part: String,
    pub pin: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Wire {
    pub id: String,
    pub from: PinRef,
    pub to: PinRef,
    pub color: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FirmwareFile {
    pub path: String,
    pub content: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MotionKind {
    /// Goes back and forth around a point, like a hammock or a swing.
    Swing,
    /// Opens and closes around a hinge, from where it is drawn.
    Hinge,
    /// Keeps turning around its axis, like a wheel or a crank.
    Spin,
    /// Slides back and forth, like a drawer.
    Slide,
}

/// A way the finished product moves, as designed. Used only to animate it.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Motion {
    pub name: String,
    pub kind: MotionKind,
    pub parts: Vec<String>,
    /// A point the movement goes around, in mm.
    pub pivot: [f32; 3],
    pub axis: Axis,
    /// Degrees, or millimetres for a slide.
    pub amount: f32,
    /// How long one full cycle takes.
    pub seconds: f32,
}

/// A kind of product. A product can be several at once (a lamp is electronics and woodwork).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum Category {
    /// Furniture and other woodwork: anything with wooden sheets or boards.
    Furniture,
    /// Parts printed in 3D.
    Printed,
    /// Something that moves in use, or is built from wheels, gears and linkages.
    Mechanism,
    /// Has circuits, wires or firmware.
    Electronics,
    /// Sewn, tied or woven: fabric, webbing, rope.
    Textile,
    /// Cut and bolted metal tube, bar or sheet.
    Metalwork,
}

impl Category {
    pub const ALL: [Category; 6] =
        [Category::Furniture, Category::Printed, Category::Mechanism, Category::Electronics, Category::Textile, Category::Metalwork];

    pub fn id(self) -> &'static str {
        match self {
            Category::Furniture => "furniture",
            Category::Printed => "printed",
            Category::Mechanism => "mechanism",
            Category::Electronics => "electronics",
            Category::Textile => "textile",
            Category::Metalwork => "metalwork",
        }
    }
}

/// Catalog component categories that are moving mechanics, not electronics.
const MECHANICAL_COMPONENTS: [&str; 3] = ["mechanical", "caster", "wheel"];

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ProductGraph {
    pub requirements: Vec<Requirement>,
    pub assumptions: Vec<String>,
    pub parts: Vec<Part>,
    pub wires: Vec<Wire>,
    pub firmware: Vec<FirmwareFile>,
    #[serde(default)]
    pub counter: u32,
    #[serde(default)]
    pub parameters: Vec<Parameter>,
    #[serde(default)]
    pub joints: Vec<Joint>,
    #[serde(default)]
    pub budget_usd: Option<f64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub motions: Vec<Motion>,
    /// Typed mechanical links (hinge, slider, gear, crank). Drive the kinematics simulation.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub links: Vec<crate::link::Link>,
    /// Kinds the Chief Engineer declared. `categories()` adds the ones the content shows.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub declared_categories: Vec<Category>,
}

#[derive(Debug, Clone)]
pub enum Patch {
    AddRequirement { text: String },
    AddAssumption { text: String },
    AddComponent { catalog_id: String, name: Option<String>, position: Option<[f32; 3]> },
    AddMechanicalPart { name: String, geometry: Geometry, position: [f32; 3], rotation: [f32; 3] },
    AddBoughtPart { name: String, geometry: Geometry, position: [f32; 3], rotation: [f32; 3], bought: Bought },
    MovePart { part_id: String, position: [f32; 3], rotation: Option<[f32; 3]> },
    RemovePart { part_id: String },
    Connect { from: PinRef, to: PinRef, color: Option<String> },
    Disconnect { wire_id: String },
    WriteFirmware { path: String, content: String },
    SetParameter { name: String, label: Option<String>, value: f32, min: Option<f32>, max: Option<f32> },
    AddSolid { name: String, solid: Solid },
    UpdateSolid { part_id: String, name: Option<String>, solid: Solid },
    AddJoint { a: String, b: String, hardware: Option<String>, count: u32, glue: bool },
    RemoveJoint { joint_id: String },
    SetBudget { usd: f64 },
    SetModel { part_id: String, model: String },
    SetMotion { motion: Motion },
    SetLink { link: crate::link::Link },
    RemoveLink { link_id: String },
    SetCategories { categories: Vec<Category> },
}

#[derive(Debug, thiserror::Error)]
pub enum PatchError {
    #[error("no component `{0}` in the catalog; use search_components to find valid ids")]
    UnknownComponent(String),
    #[error("no part `{0}` in this project")]
    UnknownPart(String),
    #[error("part `{part}` has no pin `{pin}`; its pins are: {available}")]
    UnknownPin { part: String, pin: String, available: String },
    #[error("no wire `{0}` in this project")]
    UnknownWire(String),
    #[error("those two pins are already connected")]
    DuplicateWire,
    #[error("a pin cannot be wired to itself")]
    SelfWire,
    #[error("no material `{0}`; use search_materials to find valid ids")]
    UnknownMaterial(String),
    #[error("{0}")]
    Invalid(String),
}

const MAX_PARTS: usize = 200;
const MAX_FILE_BYTES: usize = 200_000;
const COORDINATE_LIMIT: f32 = 5_000.0;

fn check_vector(v: [f32; 3]) -> Result<[f32; 3], PatchError> {
    if v.iter().all(|c| c.is_finite() && c.abs() <= COORDINATE_LIMIT) {
        Ok(v)
    } else {
        Err(PatchError::Invalid(format!("coordinates must be finite and within ±{COORDINATE_LIMIT} mm")))
    }
}

fn check_text(label: &str, value: &str) -> Result<String, PatchError> {
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed.len() > 2_000 {
        return Err(PatchError::Invalid(format!("{label} must be between 1 and 2000 characters")));
    }
    Ok(trimmed.to_owned())
}

fn check_geometry(geometry: &Geometry) -> Result<(), PatchError> {
    if geometry.size.iter().any(|s| !s.is_finite() || *s <= 0.0 || *s > 2_000.0) {
        return Err(PatchError::Invalid("each size must be between 0 and 2000 mm".into()));
    }
    let hex = geometry.color.strip_prefix('#').unwrap_or("");
    if hex.len() != 6 || !hex.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(PatchError::Invalid("color must look like #aabbcc".into()));
    }
    Ok(())
}

/// The number at the end of an id made by `next_id` (`P12` is 12); 0 when there is none or it can't be one.
fn id_number(id: &str) -> u32 {
    let digits = id.len() - id.trim_end_matches(|c: char| c.is_ascii_digit()).len();
    id[id.len() - digits..].parse().unwrap_or(0)
}

pub fn is_safe_relative_path(path: &str) -> bool {
    !path.is_empty()
        && path.len() <= 200
        && !path.starts_with('/')
        && !path.contains('\\')
        && !path.contains('\0')
        && path.split('/').all(|s| !s.is_empty() && s != "." && s != "..")
}

impl Part {
    pub fn is_owned(&self) -> bool {
        self.bought.as_ref().is_some_and(|b| b.owned)
    }
}

impl ProductGraph {
    pub fn part(&self, id: &str) -> Option<&Part> {
        self.parts.iter().find(|p| p.id == id)
    }

    /// The single source of truth for what kind of product this is: every kind the content shows
    /// (materials used, wires or firmware, motion) plus the ones the Chief Engineer declared, in a fixed order.
    pub fn categories(&self, catalog: &Catalog) -> Vec<Category> {
        let mut found: HashSet<Category> = self.declared_categories.iter().copied().collect();
        if !self.wires.is_empty() || !self.firmware.is_empty() {
            found.insert(Category::Electronics);
        }
        // A flap that hinges or slides on a bag is cloth moving, not a mechanism: only motions that involve
        // something other than textile (or something unknown, or no part at all) count.
        let is_cloth = |id: &String| {
            self.parts
                .iter()
                .find(|p| &p.id == id)
                .and_then(|p| p.solid.as_ref())
                .and_then(|s| catalog.material(&s.material))
                .is_some_and(|m| m.family == Family::Textile)
        };
        if self.motions.iter().any(|m| m.kind != MotionKind::Swing && !(!m.parts.is_empty() && m.parts.iter().all(is_cloth))) {
            found.insert(Category::Mechanism);
        }
        for part in &self.parts {
            if let Some(component) = part.catalog_id.as_deref().and_then(|id| catalog.get(id)) {
                if MECHANICAL_COMPONENTS.contains(&component.category.as_str()) {
                    found.insert(Category::Mechanism);
                } else {
                    found.insert(Category::Electronics);
                }
            }
            if let Some(material) = part.solid.as_ref().and_then(|s| catalog.material(&s.material)) {
                if material.form == Form::Filament {
                    found.insert(Category::Printed);
                } else if material.form.is_stock() {
                    match material.family {
                        Family::Wood => found.insert(Category::Furniture),
                        Family::Metal => found.insert(Category::Metalwork),
                        Family::Textile => found.insert(Category::Textile),
                        Family::Plastic => false,
                    };
                }
            }
        }
        Category::ALL.into_iter().filter(|c| found.contains(c)).collect()
    }

    fn next_id(&mut self, prefix: &str) -> String {
        self.counter += 1;
        format!("{prefix}{}", self.counter)
    }

    fn max_id_number(&self) -> u32 {
        let ids = self
            .parts
            .iter()
            .map(|p| &p.id)
            .chain(self.wires.iter().map(|w| &w.id))
            .chain(self.requirements.iter().map(|r| &r.id))
            .chain(self.links.iter().map(|l| &l.id));
        ids.map(|id| id_number(id)).max().unwrap_or(0)
    }

    /// Makes sure `next_id` can't repeat an id the graph already has (a file may leave `counter` out).
    pub fn normalize_counter(&mut self) {
        self.counter = self.counter.max(self.max_id_number());
    }

    /// Checks a whole graph that came from outside (a shared design) against the rules `apply` enforces edit by edit.
    pub fn validate(&self, catalog: &Catalog) -> Result<(), PatchError> {
        let duplicate = |kind: &str, id: &str| PatchError::Invalid(format!("two {kind}s share the id `{id}`"));
        if self.parts.len() > MAX_PARTS {
            return Err(PatchError::Invalid(format!("a project is limited to {MAX_PARTS} parts")));
        }
        // Real projects stay far below this; a tampered link near u32::MAX would overflow `next_id` a few edits later.
        if self.counter.max(self.max_id_number()) > 1_000_000 {
            return Err(PatchError::Invalid("the ids in this project are out of range".into()));
        }
        let mut ids = HashSet::new();
        for part in &self.parts {
            if !ids.insert(part.id.as_str()) {
                return Err(duplicate("part", &part.id));
            }
            check_vector(part.position)?;
            check_vector(part.rotation)?;
            if let Some(id) = &part.catalog_id
                && catalog.get(id).is_none()
            {
                return Err(PatchError::UnknownComponent(id.clone()));
            }
            if let Some(geometry) = &part.custom {
                check_text("name", &part.name)?;
                check_geometry(geometry)?;
            }
        }
        let mut ids = HashSet::new();
        for requirement in &self.requirements {
            if !ids.insert(requirement.id.as_str()) {
                return Err(duplicate("requirement", &requirement.id));
            }
            check_text("requirement", &requirement.text)?;
        }
        for assumption in &self.assumptions {
            check_text("assumption", assumption)?;
        }
        let mut ids = HashSet::new();
        let mut pairs = HashSet::new();
        for wire in &self.wires {
            if !ids.insert(wire.id.as_str()) {
                return Err(duplicate("wire", &wire.id));
            }
            let (from, to) = (self.resolve_pin(catalog, &wire.from)?, self.resolve_pin(catalog, &wire.to)?);
            if from != wire.from || to != wire.to {
                return Err(PatchError::Invalid(format!("wire `{}` must use the exact pin names", wire.id)));
            }
            if from == to {
                return Err(PatchError::SelfWire);
            }
            if pairs.contains(&(&wire.to, &wire.from)) || !pairs.insert((&wire.from, &wire.to)) {
                return Err(PatchError::DuplicateWire);
            }
        }
        if self.links.len() > 40 {
            return Err(PatchError::Invalid("a project is limited to 40 links".into()));
        }
        let mut ids = HashSet::new();
        for link in &self.links {
            if !ids.insert(link.id.as_str()) {
                return Err(duplicate("link", &link.id));
            }
            check_text("link name", &link.name)?;
            link.clone().validate().map_err(PatchError::Invalid)?;
        }
        let mut paths = HashSet::new();
        for file in &self.firmware {
            if !is_safe_relative_path(&file.path) {
                return Err(PatchError::Invalid("path must be relative, without `..`".into()));
            }
            if file.content.len() > MAX_FILE_BYTES {
                return Err(PatchError::Invalid("file is too large".into()));
            }
            if !paths.insert(file.path.as_str()) {
                return Err(PatchError::Invalid(format!("two firmware files share the path `{}`", file.path)));
            }
        }
        Ok(())
    }

    fn staging_position(&self) -> [f32; 3] {
        let n = self.parts.iter().filter(|p| p.catalog_id.is_some()).count();
        [((n % 4) as f32 - 1.5) * 85.0, 0.0, 110.0 + (n / 4) as f32 * 80.0]
    }

    fn resolve_pin(&self, catalog: &Catalog, pin: &PinRef) -> Result<PinRef, PatchError> {
        let part = self.part(&pin.part).ok_or_else(|| PatchError::UnknownPart(pin.part.clone()))?;
        let component = part.catalog_id.as_deref().and_then(|id| catalog.get(id));
        match component.and_then(|c| c.pin(&pin.pin)) {
            Some(found) => Ok(PinRef { part: part.id.clone(), pin: found.name.clone() }),
            None => Err(PatchError::UnknownPin {
                part: part.id.clone(),
                pin: pin.pin.clone(),
                available: component
                    .map(|c| c.pins.iter().map(|p| p.name.as_str()).collect::<Vec<_>>().join(", "))
                    .unwrap_or_else(|| "none".into()),
            }),
        }
    }

    pub fn apply(&mut self, catalog: &Catalog, patch: Patch) -> Result<Vec<EventPayload>, PatchError> {
        match patch {
            Patch::AddRequirement { text } => {
                let text = check_text("requirement", &text)?;
                let requirement = Requirement { id: self.next_id("R"), text };
                self.requirements.push(requirement.clone());
                Ok(vec![EventPayload::RequirementAdded { requirement }])
            }
            Patch::AddAssumption { text } => {
                let text = check_text("assumption", &text)?;
                self.assumptions.push(text.clone());
                Ok(vec![EventPayload::AssumptionAdded { text }])
            }
            Patch::AddComponent { catalog_id, name, position } => {
                let component = catalog
                    .get(&catalog_id)
                    .ok_or_else(|| PatchError::UnknownComponent(catalog_id.clone()))?;
                if self.parts.len() >= MAX_PARTS {
                    return Err(PatchError::Invalid(format!("a project is limited to {MAX_PARTS} parts")));
                }
                let position = check_vector(position.unwrap_or_else(|| self.staging_position()))?;
                let part = Part {
                    id: self.next_id("P"),
                    name: name.filter(|n| !n.trim().is_empty()).unwrap_or_else(|| component.name.clone()),
                    catalog_id: Some(component.id.clone()),
                    custom: None,
                    position,
                    rotation: [0.0; 3],
                    solid: None,
                    resolved: None,
                    bought: None,
                    model: None,
                };
                self.parts.push(part.clone());
                Ok(vec![EventPayload::ComponentAdded { part }])
            }
            Patch::AddMechanicalPart { name, geometry, position, rotation } => {
                let name = check_text("name", &name)?;
                check_geometry(&geometry)?;
                if self.parts.len() >= MAX_PARTS {
                    return Err(PatchError::Invalid(format!("a project is limited to {MAX_PARTS} parts")));
                }
                let part = Part {
                    id: self.next_id("M"),
                    name,
                    catalog_id: None,
                    custom: Some(geometry),
                    position: check_vector(position)?,
                    rotation: check_vector(rotation)?,
                    solid: None,
                    resolved: None,
                    bought: None,
                    model: None,
                };
                self.parts.push(part.clone());
                Ok(vec![EventPayload::ComponentAdded { part }])
            }
            Patch::AddBoughtPart { name, geometry, position, rotation, bought } => {
                let name = check_text("name", &name)?;
                let bought = Bought { search: check_text("search", &bought.search)?, install: check_text("install", &bought.install)?, owned: bought.owned };
                if geometry.size.iter().any(|s| !s.is_finite() || *s <= 0.0 || *s > 6_000.0) {
                    return Err(PatchError::Invalid("each size must be between 0 and 6000 mm".into()));
                }
                let hex = geometry.color.strip_prefix('#').unwrap_or("");
                if hex.len() != 6 || !hex.chars().all(|c| c.is_ascii_hexdigit()) {
                    return Err(PatchError::Invalid("color must look like #aabbcc".into()));
                }
                if self.parts.len() >= MAX_PARTS {
                    return Err(PatchError::Invalid(format!("a project is limited to {MAX_PARTS} parts")));
                }
                let part = Part {
                    id: self.next_id("B"),
                    name,
                    catalog_id: None,
                    custom: Some(geometry),
                    position: check_vector(position)?,
                    rotation: check_vector(rotation)?,
                    solid: None,
                    resolved: None,
                    bought: Some(bought),
                    model: None,
                };
                self.parts.push(part.clone());
                Ok(vec![EventPayload::ComponentAdded { part }])
            }
            Patch::MovePart { part_id, position, rotation } => {
                let position = check_vector(position)?;
                let rotation = rotation.map(check_vector).transpose()?;
                let part = self
                    .parts
                    .iter_mut()
                    .find(|p| p.id == part_id)
                    .ok_or_else(|| PatchError::UnknownPart(part_id.clone()))?;
                part.position = position;
                if let Some(r) = rotation {
                    part.rotation = r;
                }
                if let Some(solid) = &mut part.solid {
                    solid.position = position.map(Into::into);
                    solid.rotation = part.rotation;
                }
                if let Some(resolved) = &mut part.resolved {
                    resolved.position = position;
                }
                Ok(vec![EventPayload::ComponentMoved { part_id, position, rotation: part.rotation }])
            }
            Patch::SetModel { part_id, model } => {
                let part = self.parts.iter_mut().find(|p| p.id == part_id).ok_or_else(|| PatchError::UnknownPart(part_id.clone()))?;
                part.model = Some(model.clone());
                Ok(vec![EventPayload::ModelSet { part_id, model }])
            }
            Patch::SetMotion { mut motion } => {
                if let Some(missing) = motion.parts.iter().find(|id| self.part(id).is_none()) {
                    return Err(PatchError::UnknownPart(missing.clone()));
                }
                // A motion with no parts removes the one with that name.
                self.motions.retain(|m| m.name != motion.name);
                let limit = match motion.kind {
                    MotionKind::Swing => 45.0,
                    MotionKind::Hinge => 180.0,
                    MotionKind::Spin => 360.0,
                    MotionKind::Slide => 2000.0,
                };
                motion.amount = if motion.amount.is_finite() { motion.amount.clamp(-limit, limit) } else { 0.0 };
                motion.seconds = if motion.seconds.is_finite() { motion.seconds.clamp(0.5, 20.0) } else { 3.0 };
                if !motion.parts.is_empty() {
                    self.motions.push(motion.clone());
                }
                Ok(vec![EventPayload::MotionSet { motion }])
            }
            Patch::SetLink { mut link } => {
                link.validate().map_err(PatchError::Invalid)?;
                if link.name.trim().is_empty() || link.parts.is_empty() {
                    return Err(PatchError::Invalid("un enlace necesita nombre y al menos una pieza que se mueva".into()));
                }
                if let Some(missing) = link.moved().find(|id| self.part(id).is_none()) {
                    return Err(PatchError::UnknownPart(missing.clone()));
                }
                if link.id.is_empty() {
                    link.id = self.next_id("L");
                } else if !self.links.iter().any(|l| l.id == link.id) {
                    return Err(PatchError::Invalid(format!("no existe el enlace `{}`; deja id vacío para crear uno nuevo", link.id)));
                }
                if self.links.len() >= 40 && !self.links.iter().any(|l| l.id == link.id) {
                    return Err(PatchError::Invalid("demasiados enlaces (máximo 40)".into()));
                }
                // A part is moved by one link only.
                for other in self.links.iter().filter(|l| l.id != link.id) {
                    if let Some(shared) = link.moved().find(|id| other.moved().any(|o| o == *id)) {
                        return Err(PatchError::Invalid(format!("la pieza `{shared}` ya la mueve el enlace `{}`; una pieza se mueve por un solo enlace", other.id)));
                    }
                }
                let mut seen: Vec<&String> = Vec::new();
                for id in link.moved() {
                    if seen.contains(&id) {
                        return Err(PatchError::Invalid(format!("la pieza `{id}` aparece dos veces en el mismo enlace")));
                    }
                    seen.push(id);
                }
                // Parent and driver must exist and must not lead back to this link.
                let mut others: Vec<&crate::link::Link> = self.links.iter().filter(|l| l.id != link.id).collect();
                let copy = link.clone();
                others.push(&copy);
                for (what, start) in [("parent", link.parent.as_deref()), ("driver", link.driver.as_deref())] {
                    let mut at = start;
                    let mut steps = 0;
                    while let Some(id) = at {
                        if id == link.id {
                            return Err(PatchError::Invalid(format!("el {what} forma un ciclo con este enlace")));
                        }
                        let found = others.iter().find(|l| l.id == id).ok_or_else(|| PatchError::Invalid(format!("no existe el enlace `{id}` indicado como {what}")))?;
                        if what == "driver" && !(found.is_rotation() || found.kind == crate::link::LinkKind::Prismatic) {
                            return Err(PatchError::Invalid("el driver debe ser un enlace que se mueva".into()));
                        }
                        at = if what == "parent" { found.parent.as_deref() } else { found.driver.as_deref() };
                        steps += 1;
                        if steps > 64 {
                            return Err(PatchError::Invalid(format!("el {what} forma un ciclo")));
                        }
                    }
                }
                if let Some(slot) = self.links.iter_mut().find(|l| l.id == link.id) {
                    *slot = link.clone();
                } else {
                    self.links.push(link.clone());
                }
                Ok(vec![EventPayload::LinkSet { link }])
            }
            Patch::RemoveLink { link_id } => {
                if !self.links.iter().any(|l| l.id == link_id) {
                    return Err(PatchError::Invalid(format!("no existe el enlace `{link_id}`")));
                }
                if let Some(user) = self.links.iter().find(|l| l.id != link_id && (l.parent.as_deref() == Some(&link_id) || l.driver.as_deref() == Some(&link_id))) {
                    return Err(PatchError::Invalid(format!("el enlace `{}` depende de `{link_id}`; quítalo primero", user.id)));
                }
                self.links.retain(|l| l.id != link_id);
                Ok(vec![EventPayload::LinkRemoved { link_id }])
            }
            Patch::RemovePart { part_id } => {
                if self.part(&part_id).is_none() {
                    return Err(PatchError::UnknownPart(part_id));
                }
                let mut events: Vec<EventPayload> = self
                    .wires
                    .iter()
                    .filter(|w| w.from.part == part_id || w.to.part == part_id)
                    .map(|w| EventPayload::WireDisconnected { wire_id: w.id.clone() })
                    .collect();
                self.wires.retain(|w| w.from.part != part_id && w.to.part != part_id);
                self.parts.retain(|p| p.id != part_id);
                events.extend(
                    self.joints
                        .iter()
                        .filter(|j| j.a == part_id || j.b == part_id)
                        .map(|j| EventPayload::JointRemoved { joint_id: j.id.clone() }),
                );
                self.joints.retain(|j| j.a != part_id && j.b != part_id);
                for motion in &mut self.motions {
                    motion.parts.retain(|id| *id != part_id);
                }
                self.motions.retain(|m| !m.parts.is_empty());
                let broken: Vec<String> = self.links.iter().filter(|l| l.moved().any(|id| *id == part_id)).map(|l| l.id.clone()).collect();
                self.links.retain(|l| !broken.contains(&l.id));
                events.extend(broken.into_iter().map(|link_id| EventPayload::LinkRemoved { link_id }));
                events.push(EventPayload::ComponentRemoved { part_id });
                Ok(events)
            }
            Patch::Connect { from, to, color } => {
                let from = self.resolve_pin(catalog, &from)?;
                let to = self.resolve_pin(catalog, &to)?;
                if from == to {
                    return Err(PatchError::SelfWire);
                }
                if self.wires.iter().any(|w| (w.from == from && w.to == to) || (w.from == to && w.to == from)) {
                    return Err(PatchError::DuplicateWire);
                }
                let color = color.unwrap_or_else(|| self.default_wire_color(catalog, &from, &to));
                let wire = Wire { id: self.next_id("W"), from, to, color };
                self.wires.push(wire.clone());
                Ok(vec![EventPayload::WireConnected { wire }])
            }
            Patch::Disconnect { wire_id } => {
                let before = self.wires.len();
                self.wires.retain(|w| w.id != wire_id);
                if self.wires.len() == before {
                    return Err(PatchError::UnknownWire(wire_id));
                }
                Ok(vec![EventPayload::WireDisconnected { wire_id }])
            }
            Patch::WriteFirmware { path, content } => {
                if !is_safe_relative_path(&path) {
                    return Err(PatchError::Invalid("path must be relative, without `..`".into()));
                }
                if content.len() > MAX_FILE_BYTES {
                    return Err(PatchError::Invalid("file is too large".into()));
                }
                let file = FirmwareFile { path: path.clone(), content };
                match self.firmware.iter_mut().find(|f| f.path == path) {
                    Some(existing) => *existing = file.clone(),
                    None => self.firmware.push(file.clone()),
                }
                Ok(vec![EventPayload::FirmwareUpdated { file }])
            }
            Patch::SetParameter { name, label, value, min, max } => {
                if !fabrication::is_parameter_name(&name) {
                    return Err(PatchError::Invalid("a parameter name uses lowercase letters, digits and `_`".into()));
                }
                let existing = self.parameters.iter().find(|p| p.name == name);
                let min = min.or_else(|| existing.and_then(|p| p.min));
                let max = max.or_else(|| existing.and_then(|p| p.max));
                if !value.is_finite() || min.is_some_and(|m| value < m) || max.is_some_and(|m| value > m) {
                    let range = |v: Option<f32>| v.map_or("any".into(), |v| v.to_string());
                    return Err(PatchError::Invalid(format!("`{name}` must be between {} and {}", range(min), range(max))));
                }
                let label = label
                    .or_else(|| existing.map(|p| p.label.clone()))
                    .unwrap_or_else(|| name.replace('_', " "));
                let parameter = Parameter { name: name.clone(), label, value, min, max };
                let mut parameters = self.parameters.clone();
                match parameters.iter().position(|p| p.name == name) {
                    Some(at) => parameters[at] = parameter.clone(),
                    None if parameters.len() < 60 => parameters.push(parameter.clone()),
                    None => return Err(PatchError::Invalid("a project is limited to 60 parameters".into())),
                }
                let mut events = vec![EventPayload::ParameterChanged { parameter }];
                let mut parts = self.parts.clone();
                for part in &mut parts {
                    let Some(solid) = part.solid.clone() else { continue };
                    let before = part.resolved.clone();
                    Self::regenerate(catalog, part, solid, &parameters)
                        .map_err(|e| PatchError::Invalid(format!("that value breaks `{}`: {e}", part.name)))?;
                    if part.resolved != before {
                        events.push(EventPayload::PartUpdated { part: part.clone() });
                    }
                }
                self.parameters = parameters;
                self.parts = parts;
                Ok(events)
            }
            Patch::AddSolid { name, solid } => {
                if self.parts.len() >= MAX_PARTS {
                    return Err(PatchError::Invalid(format!("a project is limited to {MAX_PARTS} parts")));
                }
                let mut part = Part {
                    id: String::new(),
                    name: check_text("name", &name)?,
                    catalog_id: None,
                    custom: None,
                    position: [0.0; 3],
                    rotation: [0.0; 3],
                    solid: None,
                    resolved: None,
                    bought: None,
                    model: None,
                };
                Self::regenerate(catalog, &mut part, solid, &self.parameters)?;
                part.id = self.next_id("M");
                self.parts.push(part.clone());
                Ok(vec![EventPayload::ComponentAdded { part }])
            }
            Patch::UpdateSolid { part_id, name, solid } => {
                let parameters = self.parameters.clone();
                let part = self
                    .parts
                    .iter_mut()
                    .find(|p| p.id == part_id)
                    .ok_or_else(|| PatchError::UnknownPart(part_id.clone()))?;
                let mut updated = part.clone();
                if let Some(name) = name {
                    updated.name = check_text("name", &name)?;
                }
                Self::regenerate(catalog, &mut updated, solid, &parameters)?;
                *part = updated.clone();
                Ok(vec![EventPayload::PartUpdated { part: updated }])
            }
            Patch::AddJoint { a, b, hardware, count, glue } => {
                for id in [&a, &b] {
                    if self.part(id).is_none() {
                        return Err(PatchError::UnknownPart(id.clone()));
                    }
                }
                if a == b {
                    return Err(PatchError::Invalid("a joint needs two different parts".into()));
                }
                if let Some(id) = &hardware
                    && !catalog.material(id).is_some_and(|m| m.form == oswi_catalog::Form::Hardware)
                {
                    return Err(PatchError::UnknownMaterial(id.clone()));
                }
                let soft = [&a, &b].iter().any(|id| {
                    self.part(id)
                        .and_then(|p| p.solid.as_ref())
                        .and_then(|s| catalog.material(&s.material))
                        .is_some_and(|m| m.family == oswi_catalog::Family::Textile)
                });
                if hardware.is_none() && !glue && !soft {
                    return Err(PatchError::Invalid("say what holds the joint: hardware, glue, or both. Only fabric and rope can be sewn or tied without either".into()));
                }
                if self.joints.iter().any(|j| (j.a == a && j.b == b) || (j.a == b && j.b == a)) {
                    return Err(PatchError::Invalid("those parts are already joined".into()));
                }
                let count = if hardware.is_some() { count.clamp(1, 40) } else { 0 };
                let joint = Joint { id: self.next_id("J"), a, b, hardware, count, glue };
                self.joints.push(joint.clone());
                Ok(vec![EventPayload::JointAdded { joint }])
            }
            Patch::SetBudget { usd } => {
                if !usd.is_finite() || usd <= 0.0 || usd > 1_000_000.0 {
                    return Err(PatchError::Invalid("the budget must be a positive amount in US dollars".into()));
                }
                self.budget_usd = Some(usd);
                Ok(vec![EventPayload::BudgetSet { usd }])
            }
            Patch::SetCategories { categories } => {
                let mut declared: Vec<Category> = Category::ALL.into_iter().filter(|c| categories.contains(c)).collect();
                declared.dedup();
                self.declared_categories = declared.clone();
                Ok(vec![EventPayload::CategoriesSet { categories: declared }])
            }
            Patch::RemoveJoint { joint_id } => {
                let before = self.joints.len();
                self.joints.retain(|j| j.id != joint_id);
                if self.joints.len() == before {
                    return Err(PatchError::Invalid(format!("no joint `{joint_id}`")));
                }
                Ok(vec![EventPayload::JointRemoved { joint_id }])
            }
        }
    }

    fn regenerate(catalog: &Catalog, part: &mut Part, solid: Solid, parameters: &[Parameter]) -> Result<(), PatchError> {
        let material = catalog.material(&solid.material).filter(|m| m.form.is_stock()).ok_or_else(|| PatchError::UnknownMaterial(solid.material.clone()))?;
        let resolved = fabrication::resolve(&solid, parameters).map_err(PatchError::Invalid)?;
        part.position = resolved.position;
        part.rotation = check_vector(solid.rotation)?;
        if let Some(color) = &solid.color {
            let hex = color.strip_prefix('#').unwrap_or("");
            if hex.len() != 6 || !hex.chars().all(|c| c.is_ascii_hexdigit()) {
                return Err(PatchError::Invalid(format!("el color `{color}` debe tener la forma #rrggbb")));
            }
        }
        part.custom = Some(Geometry {
            shape: match solid.shape {
                SolidShape::Cylinder => Shape::Cylinder,
                SolidShape::Sling => Shape::Sling,
                _ => Shape::Box,
            },
            size: resolved.size,
            // The colour the user chose wins; the material's catalog colour is only the default.
            color: solid.color.clone().unwrap_or_else(|| material.color.clone()),
        });
        part.catalog_id = None;
        part.solid = Some(solid);
        part.resolved = Some(resolved);
        Ok(())
    }

    fn default_wire_color(&self, catalog: &Catalog, a: &PinRef, b: &PinRef) -> String {
        use oswi_catalog::PinKind;
        let kind = |p: &PinRef| {
            self.part(&p.part)
                .and_then(|part| part.catalog_id.as_deref())
                .and_then(|id| catalog.get(id))
                .and_then(|c| c.pin(&p.pin))
                .map(|pin| pin.kind)
        };
        let kinds = [kind(a), kind(b)];
        let has = |k: PinKind| kinds.contains(&Some(k));
        if has(PinKind::Ground) {
            "#2f3133".into()
        } else if has(PinKind::PowerOut) || has(PinKind::PowerIn) {
            "#e5484d".into()
        } else if has(PinKind::MotorOut) {
            "#f5a623".into()
        } else {
            const SIGNAL: [&str; 5] = ["#3b82f6", "#22a06b", "#8b5cf6", "#e8c21c", "#14b8a6"];
            SIGNAL[self.wires.len() % SIGNAL.len()].into()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup() -> (Catalog, ProductGraph) {
        let catalog = Catalog::builtin().unwrap();
        let mut graph = ProductGraph::default();
        for id in ["esp32-devkitc", "hc-sr04"] {
            graph
                .apply(&catalog, Patch::AddComponent { catalog_id: id.into(), name: None, position: None })
                .unwrap();
        }
        (catalog, graph)
    }

    fn pin(part: &str, pin: &str) -> PinRef {
        PinRef { part: part.into(), pin: pin.into() }
    }

    #[test]
    fn connects_pins_case_insensitively_and_rejects_duplicates() {
        let (catalog, mut graph) = setup();
        graph.apply(&catalog, Patch::Connect { from: pin("P1", "gnd"), to: pin("P2", "GND"), color: None }).unwrap();
        assert_eq!(graph.wires[0].from.pin, "GND");
        let reversed = Patch::Connect { from: pin("P2", "GND"), to: pin("P1", "GND"), color: None };
        assert!(matches!(graph.apply(&catalog, reversed), Err(PatchError::DuplicateWire)));
    }

    #[test]
    fn unknown_pin_lists_alternatives() {
        let (catalog, mut graph) = setup();
        let err = graph
            .apply(&catalog, Patch::Connect { from: pin("P1", "D99"), to: pin("P2", "GND"), color: None })
            .unwrap_err();
        assert!(err.to_string().contains("GPIO23"));
    }

    #[test]
    fn removing_a_part_removes_its_wires() {
        let (catalog, mut graph) = setup();
        graph.apply(&catalog, Patch::Connect { from: pin("P1", "GND"), to: pin("P2", "GND"), color: None }).unwrap();
        let events = graph.apply(&catalog, Patch::RemovePart { part_id: "P2".into() }).unwrap();
        assert_eq!(events.len(), 2);
        assert!(graph.wires.is_empty());
    }

    #[test]
    fn rejects_traversal_paths() {
        let (catalog, mut graph) = setup();
        for path in ["../x", "/etc/passwd", "a/../../b", ""] {
            let patch = Patch::WriteFirmware { path: path.into(), content: String::new() };
            assert!(graph.apply(&catalog, patch).is_err(), "{path}");
        }
    }

    fn wired() -> (Catalog, ProductGraph) {
        let (catalog, mut graph) = setup();
        graph.apply(&catalog, Patch::Connect { from: pin("P1", "GND"), to: pin("P2", "GND"), color: None }).unwrap();
        graph.apply(&catalog, Patch::WriteFirmware { path: "src/main.cpp".into(), content: "x".into() }).unwrap();
        graph.apply(&catalog, Patch::AddRequirement { text: "goes fast".into() }).unwrap();
        graph.apply(&catalog, Patch::AddAssumption { text: "indoors".into() }).unwrap();
        let geometry = Geometry { shape: Shape::Box, size: [10.0; 3], color: "#aabbcc".into() };
        let patch = Patch::AddMechanicalPart { name: "Base".into(), geometry, position: [0.0; 3], rotation: [0.0; 3] };
        graph.apply(&catalog, patch).unwrap();
        (catalog, graph)
    }

    #[test]
    fn validates_a_graph_built_by_patches() {
        let (catalog, graph) = wired();
        graph.validate(&catalog).unwrap();
    }

    #[test]
    fn validate_rejects_bad_coordinates() {
        let (catalog, graph) = wired();
        for bad in [f32::INFINITY, f32::NAN, 1e30, -5_001.0] {
            let mut g = graph.clone();
            g.parts[0].position[0] = bad;
            assert!(g.validate(&catalog).is_err(), "position {bad}");
            let mut g = graph.clone();
            g.parts[1].rotation[2] = bad;
            assert!(g.validate(&catalog).is_err(), "rotation {bad}");
        }
    }

    #[test]
    fn validate_rejects_bad_custom_geometry() {
        let (catalog, graph) = wired();
        for size in [0.0, -1.0, 2_001.0, f32::NAN] {
            let mut g = graph.clone();
            g.parts[2].custom.as_mut().unwrap().size[1] = size;
            assert!(g.validate(&catalog).is_err(), "size {size}");
        }
        for color in ["red", "#abc", "#gggggg", ""] {
            let mut g = graph.clone();
            g.parts[2].custom.as_mut().unwrap().color = color.into();
            assert!(g.validate(&catalog).is_err(), "color {color}");
        }
    }

    #[test]
    fn validate_rejects_unknown_catalog_parts_and_too_many_parts() {
        let (catalog, graph) = wired();
        let mut g = graph.clone();
        g.parts[0].catalog_id = Some("nope".into());
        assert!(matches!(g.validate(&catalog), Err(PatchError::UnknownComponent(_))));

        let mut g = graph;
        g.wires.clear();
        let template = g.parts[2].clone();
        g.parts = (0..=MAX_PARTS).map(|i| Part { id: format!("M{i}"), ..template.clone() }).collect();
        assert!(g.validate(&catalog).is_err());
        g.parts.pop();
        assert!(g.validate(&catalog).is_ok());
    }

    #[test]
    fn validate_rejects_duplicate_ids() {
        let (catalog, graph) = wired();
        let mut g = graph.clone();
        g.parts[1].id = "P1".into();
        assert!(g.validate(&catalog).is_err());
        let mut g = graph.clone();
        g.requirements.push(g.requirements[0].clone());
        assert!(g.validate(&catalog).is_err());
        let mut g = graph;
        g.wires.push(Wire { from: pin("P1", "3V3"), to: pin("P2", "VCC"), ..g.wires[0].clone() });
        assert!(g.validate(&catalog).is_err());
    }

    #[test]
    fn validate_rejects_bad_wires() {
        let (catalog, graph) = wired();
        let wire = |from, to| Wire { id: "W9".into(), from, to, color: "#fff".into() };
        let cases = [
            wire(pin("P1", "GND"), pin("P9", "GND")),
            wire(pin("P1", "GND"), pin("P2", "D99")),
            wire(pin("P1", "GND"), pin("P1", "GND")),
            wire(pin("P2", "GND"), pin("P1", "GND")),
            wire(pin("P1", "gnd"), pin("P2", "VCC")),
        ];
        for case in cases {
            let mut g = graph.clone();
            g.wires.push(case.clone());
            assert!(g.validate(&catalog).is_err(), "{case:?}");
        }
    }

    #[test]
    fn validate_rejects_bad_firmware_and_text() {
        let (catalog, graph) = wired();
        for path in ["../x", "/etc/passwd", "a\\b", ""] {
            let mut g = graph.clone();
            g.firmware[0].path = path.into();
            assert!(g.validate(&catalog).is_err(), "{path}");
        }
        let mut g = graph.clone();
        g.firmware[0].content = "x".repeat(MAX_FILE_BYTES + 1);
        assert!(g.validate(&catalog).is_err());
        let mut g = graph.clone();
        g.firmware.push(g.firmware[0].clone());
        assert!(g.validate(&catalog).is_err());
        let mut g = graph.clone();
        g.requirements[0].text = "r".repeat(2_001);
        assert!(g.validate(&catalog).is_err());
        let mut g = graph;
        g.assumptions[0] = "  ".into();
        assert!(g.validate(&catalog).is_err());
    }

    #[test]
    fn normalize_counter_moves_past_existing_ids() {
        let (catalog, graph) = wired();
        let mut g = graph.clone();
        g.counter = 0;
        g.normalize_counter();
        assert_eq!(g.counter, graph.counter);
        let patch = Patch::AddComponent { catalog_id: "hc-sr04".into(), name: None, position: None };
        g.apply(&catalog, patch).unwrap();
        g.validate(&catalog).unwrap();

        let mut high = graph;
        high.counter = 100;
        high.normalize_counter();
        assert_eq!(high.counter, 100);
    }

    #[test]
    fn validate_rejects_a_counter_that_would_overflow() {
        let (catalog, mut graph) = wired();
        graph.counter = u32::MAX;
        assert!(graph.validate(&catalog).is_err());
        graph.counter = u32::MAX - 1;
        assert!(graph.validate(&catalog).is_err());
        graph.counter = 1_000_000;
        assert!(graph.validate(&catalog).is_ok());
        graph.counter = 0;
        graph.parts[0].id = format!("P{}", u32::MAX);
        assert!(graph.validate(&catalog).is_err());
    }

    fn solid(material: &str) -> Solid {
        serde_json::from_value(serde_json::json!({
            "shape": "box", "material": material, "size": [100, 100, 10], "position": [0, 0, 0]
        }))
        .unwrap()
    }

    fn made_of(catalog: &Catalog, materials: &[&str]) -> ProductGraph {
        let mut graph = ProductGraph::default();
        for material in materials {
            graph.apply(catalog, Patch::AddSolid { name: (*material).into(), solid: solid(material) }).unwrap();
        }
        graph
    }

    #[test]
    fn a_desk_is_furniture_only() {
        let catalog = Catalog::builtin().unwrap();
        let mut desk = made_of(&catalog, &["plywood-birch-18", "pine-1x4"]);
        // Screws are hardware, not a kind of product.
        desk.joints.clear();
        assert_eq!(desk.categories(&catalog), vec![Category::Furniture]);
    }

    #[test]
    fn a_printed_stand_is_printed_and_not_electronics() {
        let catalog = Catalog::builtin().unwrap();
        let stand = made_of(&catalog, &["filament-pla"]);
        assert_eq!(stand.categories(&catalog), vec![Category::Printed]);
    }

    #[test]
    fn an_esp32_gadget_is_electronics_and_its_wooden_case_makes_it_furniture_too() {
        let (catalog, mut gadget) = setup();
        assert_eq!(gadget.categories(&catalog), vec![Category::Electronics]);
        gadget.apply(&catalog, Patch::AddSolid { name: "caja".into(), solid: solid("plywood-birch-12") }).unwrap();
        gadget.apply(&catalog, Patch::Connect { from: pin("P1", "GND"), to: pin("P2", "GND"), color: None }).unwrap();
        assert_eq!(gadget.categories(&catalog), vec![Category::Furniture, Category::Electronics]);
    }

    #[test]
    fn a_sewn_bag_is_textile() {
        let catalog = Catalog::builtin().unwrap();
        let bag = made_of(&catalog, &["canvas-cotton", "webbing-25"]);
        assert_eq!(bag.categories(&catalog), vec![Category::Textile]);
    }

    #[test]
    fn the_chosen_colour_of_a_piece_wins_over_the_material_colour() {
        let catalog = Catalog::builtin().unwrap();
        let mut graph = made_of(&catalog, &["filament-petg"]);
        assert_eq!(graph.parts[0].custom.as_ref().unwrap().color, catalog.material("filament-petg").unwrap().color);
        let mut black = solid("filament-petg");
        black.color = Some("#1d1f22".into());
        graph.apply(&catalog, Patch::AddSolid { name: "gancho negro".into(), solid: black.clone() }).unwrap();
        assert_eq!(graph.parts[1].custom.as_ref().unwrap().color, "#1d1f22");
        black.color = Some("negro".into());
        assert!(graph.apply(&catalog, Patch::AddSolid { name: "x".into(), solid: black }).is_err());
    }

    #[test]
    fn a_hinging_pocket_flap_does_not_make_a_bag_a_mechanism() {
        let catalog = Catalog::builtin().unwrap();
        let mut bag = made_of(&catalog, &["canvas-cotton", "webbing-25"]);
        let motion = |parts: Vec<String>| -> Motion {
            serde_json::from_value(serde_json::json!({
                "name": "solapa", "kind": "hinge", "parts": parts, "pivot": [0, 0, 0], "axis": "x", "amount": 90, "seconds": 2
            }))
            .unwrap()
        };
        let flap = bag.parts[0].id.clone();
        bag.apply(&catalog, Patch::SetMotion { motion: motion(vec![flap]) }).unwrap();
        assert_eq!(bag.categories(&catalog), vec![Category::Textile]);
        // A motion that also moves a non-textile part still counts.
        let mut mixed = made_of(&catalog, &["canvas-cotton", "plywood-birch-18"]);
        let both: Vec<String> = mixed.parts.iter().map(|p| p.id.clone()).collect();
        mixed.apply(&catalog, Patch::SetMotion { motion: motion(both) }).unwrap();
        assert!(mixed.categories(&catalog).contains(&Category::Mechanism));
    }

    #[test]
    fn motion_and_mechanical_components_make_a_mechanism_but_a_swing_does_not() {
        let catalog = Catalog::builtin().unwrap();
        let mut graph = made_of(&catalog, &["plywood-birch-18"]);
        let part = graph.parts[0].id.clone();
        let motion = |kind: &str| -> Motion {
            serde_json::from_value(serde_json::json!({
                "name": "m", "kind": kind, "parts": [part], "pivot": [0, 0, 0], "axis": "x", "amount": 30, "seconds": 2
            }))
            .unwrap()
        };
        graph.apply(&catalog, Patch::SetMotion { motion: motion("swing") }).unwrap();
        assert_eq!(graph.categories(&catalog), vec![Category::Furniture]);
        graph.apply(&catalog, Patch::SetMotion { motion: motion("slide") }).unwrap();
        assert_eq!(graph.categories(&catalog), vec![Category::Furniture, Category::Mechanism]);
    }

    #[test]
    fn the_chief_can_declare_categories_and_old_graphs_still_load() {
        let catalog = Catalog::builtin().unwrap();
        let mut graph = ProductGraph::default();
        let events = graph
            .apply(&catalog, Patch::SetCategories { categories: vec![Category::Textile, Category::Textile, Category::Furniture] })
            .unwrap();
        assert!(matches!(&events[0], EventPayload::CategoriesSet { categories } if categories == &[Category::Furniture, Category::Textile]));
        assert_eq!(graph.categories(&catalog), vec![Category::Furniture, Category::Textile]);
        graph.apply(&catalog, Patch::SetCategories { categories: vec![] }).unwrap();
        assert!(graph.categories(&catalog).is_empty());
        let old: ProductGraph =
            serde_json::from_str(r#"{"requirements":[],"assumptions":[],"parts":[],"wires":[],"firmware":[]}"#).unwrap();
        assert!(old.declared_categories.is_empty());
        assert!(serde_json::from_str::<Category>("\"furnture\"").is_err());
    }
}
