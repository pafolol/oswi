use serde::{Deserialize, Deserializer, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Parameter {
    pub name: String,
    pub label: String,
    pub value: f32,
    #[serde(default)]
    pub min: Option<f32>,
    #[serde(default)]
    pub max: Option<f32>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(transparent)]
pub struct Expr(pub String);

impl<'de> Deserialize<'de> for Expr {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(untagged)]
        enum Raw {
            Number(f64),
            Text(String),
        }
        Ok(Expr(match Raw::deserialize(deserializer)? {
            Raw::Number(n) => n.to_string(),
            Raw::Text(t) => t,
        }))
    }
}

impl From<f32> for Expr {
    fn from(value: f32) -> Self {
        Expr(value.to_string())
    }
}

impl From<&str> for Expr {
    fn from(value: &str) -> Self {
        Expr(value.to_owned())
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SolidShape {
    Box,
    Cylinder,
    Extrusion,
    Shell,
    /// Hanging cloth: size is [length, depth of the curve, width].
    Sling,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Axis {
    X,
    Y,
    Z,
}

impl Axis {
    pub fn index(self) -> usize {
        self as usize
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Hole {
    pub axis: Axis,
    pub position: [Expr; 3],
    pub diameter: Expr,
    #[serde(default)]
    pub depth: Option<Expr>,
    #[serde(default)]
    pub purpose: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Solid {
    pub shape: SolidShape,
    pub material: String,
    pub size: [Expr; 3],
    pub position: [Expr; 3],
    #[serde(default)]
    pub rotation: [f32; 3],
    #[serde(default)]
    pub holes: Vec<Hole>,
    #[serde(default)]
    pub fillet: Option<Expr>,
    #[serde(default)]
    pub profile: Vec<[Expr; 2]>,
    #[serde(default)]
    pub wall: Option<Expr>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ResolvedHole {
    pub axis: Axis,
    pub position: [f32; 3],
    pub diameter: f32,
    pub depth: Option<f32>,
    #[serde(default)]
    pub purpose: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Resolved {
    pub size: [f32; 3],
    pub position: [f32; 3],
    #[serde(default)]
    pub holes: Vec<ResolvedHole>,
    #[serde(default)]
    pub fillet: Option<f32>,
    #[serde(default)]
    pub profile: Vec<[f32; 2]>,
    #[serde(default)]
    pub wall: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Joint {
    pub id: String,
    pub a: String,
    pub b: String,
    #[serde(default)]
    pub hardware: Option<String>,
    #[serde(default)]
    pub count: u32,
    #[serde(default)]
    pub glue: bool,
}

pub const MAX_SIZE_MM: f32 = 3_000.0;

pub fn is_parameter_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 40
        && name.starts_with(|c: char| c.is_ascii_lowercase())
        && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
        && !matches!(name, "min" | "max")
}

struct Parser<'a> {
    text: &'a [u8],
    at: usize,
    depth: u8,
    values: &'a HashMap<&'a str, f32>,
}

impl Parser<'_> {
    fn peek(&mut self) -> Option<u8> {
        while self.text.get(self.at).is_some_and(u8::is_ascii_whitespace) {
            self.at += 1;
        }
        self.text.get(self.at).copied()
    }

    fn eat(&mut self, c: u8) -> bool {
        let found = self.peek() == Some(c);
        self.at += usize::from(found);
        found
    }

    fn sum(&mut self) -> Result<f32, String> {
        let mut value = self.product()?;
        loop {
            if self.eat(b'+') {
                value += self.product()?;
            } else if self.eat(b'-') {
                value -= self.product()?;
            } else {
                return Ok(value);
            }
        }
    }

    fn product(&mut self) -> Result<f32, String> {
        let mut value = self.unary()?;
        loop {
            if self.eat(b'*') {
                value *= self.unary()?;
            } else if self.eat(b'/') {
                value /= self.unary()?;
            } else {
                return Ok(value);
            }
        }
    }

    fn unary(&mut self) -> Result<f32, String> {
        self.depth += 1;
        if self.depth > 40 {
            return Err("it is nested too deeply".into());
        }
        let value = if self.eat(b'-') { -self.unary()? } else { self.atom()? };
        self.depth -= 1;
        Ok(value)
    }

    fn word(&mut self, accept: fn(u8) -> bool) -> &str {
        let start = self.at;
        while self.text.get(self.at).is_some_and(|c| accept(*c)) {
            self.at += 1;
        }
        std::str::from_utf8(&self.text[start..self.at]).unwrap_or("")
    }

    fn atom(&mut self) -> Result<f32, String> {
        if self.eat(b'(') {
            let value = self.sum()?;
            return if self.eat(b')') { Ok(value) } else { Err("a `)` is missing".into()) };
        }
        match self.peek() {
            Some(c) if c.is_ascii_digit() || c == b'.' => {
                let word = self.word(|c| c.is_ascii_digit() || c == b'.');
                word.parse().map_err(|_| format!("`{word}` is not a number"))
            }
            Some(c) if c.is_ascii_alphabetic() => {
                let word = self.word(|c| c.is_ascii_alphanumeric() || c == b'_').to_owned();
                if word == "min" || word == "max" {
                    if !self.eat(b'(') {
                        return Err(format!("`{word}` needs `(a, b)`"));
                    }
                    let a = self.sum()?;
                    if !self.eat(b',') {
                        return Err(format!("`{word}` needs two values"));
                    }
                    let b = self.sum()?;
                    if !self.eat(b')') {
                        return Err("a `)` is missing".into());
                    }
                    return Ok(if word == "min" { a.min(b) } else { a.max(b) });
                }
                self.values.get(word.as_str()).copied().ok_or_else(|| format!("there is no parameter called `{word}`"))
            }
            _ => Err("a number or parameter name is missing".into()),
        }
    }
}

pub fn evaluate(expr: &Expr, values: &HashMap<&str, f32>) -> Result<f32, String> {
    let text = expr.0.as_str();
    if text.len() > 200 {
        return Err("expression is too long".into());
    }
    let mut parser = Parser { text: text.as_bytes(), at: 0, depth: 0, values };
    let value = parser
        .sum()
        .and_then(|v| if parser.peek().is_some() { Err("there is unexpected text at the end".into()) } else { Ok(v) })
        .map_err(|e| format!("cannot read `{text}`: {e}"))?;
    if value.is_finite() { Ok((value * 100.0).round() / 100.0) } else { Err(format!("`{text}` does not give a finite number")) }
}

pub fn resolve(solid: &Solid, parameters: &[Parameter]) -> Result<Resolved, String> {
    let values: HashMap<&str, f32> = parameters.iter().map(|p| (p.name.as_str(), p.value)).collect();
    let value = |e: &Expr| evaluate(e, &values);
    let vector = |v: &[Expr; 3]| -> Result<[f32; 3], String> { Ok([value(&v[0])?, value(&v[1])?, value(&v[2])?]) };

    let mut size = vector(&solid.size)?;
    let position = vector(&solid.position)?;
    let mut profile = solid.profile.iter().map(|[x, y]| Ok([value(x)?, value(y)?])).collect::<Result<Vec<_>, String>>()?;
    if solid.shape == SolidShape::Extrusion {
        if profile.len() < 3 || profile.len() > 64 {
            return Err("an extrusion needs a profile of 3 to 64 [x, y] points".into());
        }
        let mut origin = [0.0; 2];
        for axis in 0..2 {
            let low = profile.iter().map(|p| p[axis]).fold(f32::MAX, f32::min);
            let high = profile.iter().map(|p| p[axis]).fold(f32::MIN, f32::max);
            size[axis] = high - low;
            origin[axis] = if axis == 0 { (low + high) / 2.0 } else { low };
        }
        for point in &mut profile {
            *point = [point[0] - origin[0], point[1] - origin[1]];
        }
    }
    if solid.shape == SolidShape::Cylinder {
        size[2] = size[0];
    }
    if size.iter().any(|s| !s.is_finite() || *s <= 0.0 || *s > MAX_SIZE_MM) {
        return Err(format!("every size must be between 0 and {MAX_SIZE_MM} mm, but this gives {size:?}"));
    }
    let wall = match solid.shape {
        SolidShape::Shell => {
            let wall = solid.wall.as_ref().map(value).transpose()?.unwrap_or(2.4);
            if wall < 0.8 || wall * 2.0 >= size[0].min(size[2]) || wall >= size[1] {
                return Err(format!("a {wall} mm wall does not leave a hollow inside a box of {size:?}"));
            }
            Some(wall)
        }
        _ => None,
    };
    if position.iter().any(|p| p.abs() > 5_000.0) {
        return Err("position must be within ±5000 mm".into());
    }

    if solid.holes.len() > 40 {
        return Err("a part is limited to 40 holes".into());
    }
    let mut holes = Vec::new();
    for hole in &solid.holes {
        let at = vector(&hole.position)?;
        let diameter = value(&hole.diameter)?;
        let depth = hole.depth.as_ref().map(value).transpose()?;
        if diameter <= 0.0 || depth.is_some_and(|d| d <= 0.0) {
            return Err("hole diameter and depth must be positive".into());
        }
        let limits = [(-size[0] / 2.0, size[0] / 2.0), (0.0, size[1]), (-size[2] / 2.0, size[2] / 2.0)];
        for axis in 0..3 {
            let (low, high) = limits[axis];
            if axis != hole.axis.index() && (at[axis] - diameter / 2.0 < low - 0.01 || at[axis] + diameter / 2.0 > high + 0.01) {
                return Err(format!(
                    "a {diameter} mm hole at {at:?} runs off the edge of the part; positions are measured from the centre of its base"
                ));
            }
        }
        holes.push(ResolvedHole { axis: hole.axis, position: at, diameter, depth, purpose: hole.purpose.clone() });
    }
    let fillet = solid.fillet.as_ref().map(value).transpose()?.filter(|f| *f > 0.0);
    Ok(Resolved { size, position, holes, fillet, profile, wall })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn value(text: &str) -> Result<f32, String> {
        evaluate(&Expr::from(text), &HashMap::from([("width", 1400.0), ("t", 18.0)]))
    }

    #[test]
    fn evaluates_arithmetic_over_parameters() {
        assert_eq!(value("width - 2*t").unwrap(), 1364.0);
        assert_eq!(value("-(width/2) + t").unwrap(), -682.0);
        assert_eq!(value("min(width, 1000) + max(t, 2)").unwrap(), 1018.0);
    }

    #[test]
    fn rejects_anything_that_is_not_arithmetic() {
        for text in ["height", "width;", "1/0", "system('x')", "((((", "", &"(".repeat(150)] {
            assert!(value(text).is_err(), "{text}");
        }
    }
}
