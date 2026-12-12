//! Typed mechanical links: how parts move relative to each other (as opposed to `Joint`, which is a
//! fastener between two touching parts). The drawn pose is always joint value 0.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LinkKind {
    /// No movement relative to the frame (a bracket on a moving door, for example).
    Fixed,
    /// Hinge: turns around `axis` through `pivot`, limited to `min..max` degrees.
    Revolute,
    /// Slider: moves along `axis`, limited to `min..max` mm.
    Prismatic,
    /// Turns like a revolute, driven by another link through meshed gears: value = -ratio x driver.
    Gear,
    /// Turns like a revolute, driven by another link through a belt or chain: value = ratio x driver.
    Belt,
    /// Crank, connecting rod and slider. Value is the crank angle in degrees.
    Crank,
}

impl LinkKind {
    pub fn label(self) -> &'static str {
        match self {
            LinkKind::Fixed => "fijo",
            LinkKind::Revolute => "bisagra",
            LinkKind::Prismatic => "corredera",
            LinkKind::Gear => "engranes",
            LinkKind::Belt => "banda",
            LinkKind::Crank => "biela-manivela",
        }
    }
}

fn unit_x() -> [f32; 3] {
    [1.0, 0.0, 0.0]
}

fn one() -> f32 {
    1.0
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Link {
    #[serde(default)]
    pub id: String,
    pub name: String,
    pub kind: LinkKind,
    /// Another link whose moving parts carry this one; none means the frame of the product.
    #[serde(default)]
    pub parent: Option<String>,
    /// Parts that move together (for a crank: the crank arm).
    pub parts: Vec<String>,
    /// A point on the rotation axis, in mm, as drawn.
    #[serde(default)]
    pub pivot: [f32; 3],
    /// Rotation axis (revolute, gear, belt, crank) or sliding direction (prismatic). Normalised on save.
    #[serde(default = "unit_x")]
    pub axis: [f32; 3],
    /// Limits: degrees for rotations, mm for a slider. A crank turns freely by default.
    #[serde(default)]
    pub min: f32,
    #[serde(default)]
    pub max: f32,
    /// Gear and belt: the link that drives this one, and the ratio (driver turns per turn of this one is 1/ratio).
    #[serde(default)]
    pub driver: Option<String>,
    #[serde(default = "one")]
    pub ratio: f32,
    /// Crank: direction the slider moves in. The drawn pose has the crank pointing along it.
    #[serde(default = "unit_x")]
    pub slide_axis: [f32; 3],
    #[serde(default)]
    pub crank_radius: f32,
    #[serde(default)]
    pub rod_length: f32,
    /// Crank: distance of the slider line from the crank axis, sideways (mm).
    #[serde(default)]
    pub offset: f32,
    #[serde(default)]
    pub rod_parts: Vec<String>,
    #[serde(default)]
    pub slider_parts: Vec<String>,
}

impl Link {
    pub fn is_rotation(&self) -> bool {
        matches!(self.kind, LinkKind::Revolute | LinkKind::Gear | LinkKind::Belt | LinkKind::Crank)
    }

    /// Every part this link moves.
    pub fn moved(&self) -> impl Iterator<Item = &String> {
        self.parts.iter().chain(&self.rod_parts).chain(&self.slider_parts)
    }

    pub fn unit(&self) -> &'static str {
        if self.kind == LinkKind::Prismatic { "mm" } else { "°" }
    }
}

fn norm(v: [f32; 3]) -> Option<[f32; 3]> {
    let l = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    (l.is_finite() && l > 1e-6 && v.iter().all(|c| c.is_finite())).then(|| v.map(|c| c / l))
}

impl Link {
    /// Checks the numbers of one link; relations to other links and parts are checked by the graph.
    pub fn validate(&mut self) -> Result<(), String> {
        let finite = |v: &[f32]| v.iter().all(|c| c.is_finite());
        if !finite(&self.pivot) || !finite(&[self.min, self.max, self.ratio, self.crank_radius, self.rod_length, self.offset]) {
            return Err("los números del enlace deben ser finitos".into());
        }
        self.axis = norm(self.axis).ok_or("el eje no puede ser cero")?;
        match self.kind {
            LinkKind::Fixed => {}
            LinkKind::Crank => {
                self.slide_axis = norm(self.slide_axis).ok_or("la dirección de la corredera no puede ser cero")?;
                let dot: f32 = (0..3).map(|k| self.axis[k] * self.slide_axis[k]).sum();
                if dot.abs() > 0.01 {
                    return Err("el eje de la manivela debe ser perpendicular a la dirección de la corredera".into());
                }
                if self.crank_radius <= 0.0 || self.rod_length <= 0.0 {
                    return Err("la manivela necesita crank_radius y rod_length mayores que cero (mm)".into());
                }
                if self.rod_parts.is_empty() || self.slider_parts.is_empty() {
                    return Err("la biela-manivela necesita rod_parts (biela) y slider_parts (corredera)".into());
                }
                if self.min == 0.0 && self.max == 0.0 {
                    self.max = 360.0;
                }
            }
            LinkKind::Gear | LinkKind::Belt => {
                if self.driver.is_none() || self.ratio <= 0.0 {
                    return Err("engranes y banda necesitan driver (id de otro enlace) y un ratio mayor que cero".into());
                }
            }
            LinkKind::Revolute | LinkKind::Prismatic => {}
        }
        if matches!(self.kind, LinkKind::Revolute | LinkKind::Prismatic) && self.min >= self.max {
            return Err("min debe ser menor que max (grados o mm)".into());
        }
        if self.is_rotation() && (self.max - self.min) > 360.0 + 1e-3 {
            return Err("el rango de un giro no puede pasar de 360°".into());
        }
        if self.kind == LinkKind::Prismatic && (self.max - self.min) > 5000.0 {
            return Err("el recorrido de una corredera no puede pasar de 5000 mm".into());
        }
        Ok(())
    }
}
