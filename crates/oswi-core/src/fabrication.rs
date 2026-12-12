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
    /// A turned part: `profile` is [radius, height] points revolved around the vertical axis.
    Revolve,
    /// Hanging cloth: size is [length, depth of the curve, width].
    Sling,
    /// A 2D `section` swept along a 3D `path` (straps, handles, hooks, pipes, cables).
    Sweep,
    /// 2 to 8 cross-sections (`sections`) at different heights, lofted smoothly (bag bodies, bottles, grips).
    Loft,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SectionKind {
    /// Rectangle, optionally with rounded corners (`corner_radius`).
    #[default]
    Rect,
    Ellipse,
    /// An ellipse whose width and thickness are both 2 x `radius`.
    Circle,
}

/// One cross-section of a sweep or loft. Millimetres, each number or an expression.
/// Sweep: `width` is measured sideways to the path (horizontal where possible), `thickness` across it.
/// Loft: the section lies flat at `height` (y); `width` runs along x, `thickness` along z, and `offset` is
/// the [x, z] position of its centre.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Section {
    #[serde(default)]
    pub kind: SectionKind,
    #[serde(default)]
    pub width: Option<Expr>,
    #[serde(default)]
    pub thickness: Option<Expr>,
    #[serde(default)]
    pub radius: Option<Expr>,
    #[serde(default)]
    pub corner_radius: Option<Expr>,
    #[serde(default)]
    pub height: Option<Expr>,
    #[serde(default)]
    pub offset: Option<[Expr; 2]>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
pub struct ResolvedSection {
    /// Only `Rect` or `Ellipse`; a circle is stored as an ellipse.
    pub kind: SectionKind,
    pub width: f32,
    pub thickness: f32,
    #[serde(default)]
    pub corner_radius: f32,
    #[serde(default)]
    pub height: f32,
    #[serde(default)]
    pub offset: [f32; 2],
}

impl ResolvedSection {
    pub fn area(&self) -> f32 {
        let (w, t) = (self.width, self.thickness);
        match self.kind {
            SectionKind::Ellipse | SectionKind::Circle => std::f32::consts::FRAC_PI_4 * w * t,
            SectionKind::Rect => w * t - (4.0 - std::f32::consts::PI) * self.corner_radius.powi(2),
        }
    }

    /// Distance around the outline: the width of cloth that wraps it.
    pub fn perimeter(&self) -> f32 {
        let (w, t) = (self.width, self.thickness);
        match self.kind {
            SectionKind::Ellipse | SectionKind::Circle => {
                let (a, b) = (w / 2.0, t / 2.0);
                let h = ((a - b) / (a + b)).powi(2);
                std::f32::consts::PI * (a + b) * (1.0 + 3.0 * h / (10.0 + (4.0 - 3.0 * h).sqrt()))
            }
            SectionKind::Rect => 2.0 * (w + t) - (8.0 - 2.0 * std::f32::consts::PI) * self.corner_radius,
        }
    }
}

/// Points along the path used for length and weight. A smooth path is a Catmull-Rom curve through the
/// points (the CAD builds a spline through the same points, so lengths agree to about 1%).
pub fn path_samples(path: &[[f32; 3]], smooth: bool) -> Vec<[f32; 3]> {
    if !smooth || path.len() < 3 {
        return path.to_vec();
    }
    let at = |i: isize| path[i.clamp(0, path.len() as isize - 1) as usize];
    let mut out = vec![path[0]];
    for i in 0..path.len() as isize - 1 {
        let (p0, p1, p2, p3) = (at(i - 1), at(i), at(i + 1), at(i + 2));
        for step in 1..=12 {
            let t = step as f32 / 12.0;
            let point = [0, 1, 2].map(|k| {
                0.5 * (2.0 * p1[k] + (p2[k] - p0[k]) * t + (2.0 * p0[k] - 5.0 * p1[k] + 4.0 * p2[k] - p3[k]) * t * t + (3.0 * p1[k] - p0[k] - 3.0 * p2[k] + p3[k]) * t * t * t)
            });
            out.push(point);
        }
    }
    out
}

pub fn path_length(path: &[[f32; 3]], smooth: bool) -> f32 {
    path_samples(path, smooth).windows(2).map(|w| (0..3).map(|k| (w[1][k] - w[0][k]).powi(2)).sum::<f32>().sqrt()).sum()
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

/// Which edges a fillet or chamfer rounds. `Auto` keeps what saved designs always did:
/// edges along z for an extrusion, along y for everything else.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum EdgeSelect {
    #[default]
    Auto,
    All,
    /// Edges of the highest face (y).
    Top,
    /// Edges of the lowest face (y).
    Bottom,
    /// Edges parallel to y.
    Vertical,
    /// Edges of the face at the highest z.
    Front,
    /// Edges of the face at the lowest z.
    Back,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum HoleStyle {
    #[default]
    Plain,
    Countersink,
    Counterbore,
}

/// Repeats a hole. The hole as written is the first copy.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Pattern {
    /// `count` copies, each `step` mm from the last.
    Linear { count: Expr, step: [Expr; 3] },
    /// `count` copies around a line parallel to the hole through `center` (the hole's own axis coordinate is ignored).
    /// `sweep` is the angle covered in degrees (default 360: evenly around the full circle).
    Polar { count: Expr, center: [Expr; 3], #[serde(default)] sweep: Option<Expr> },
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
    #[serde(default)]
    pub style: HoleStyle,
    /// Countersink or counterbore diameter at the surface.
    #[serde(default)]
    pub head_diameter: Option<Expr>,
    /// Counterbore depth.
    #[serde(default)]
    pub head_depth: Option<Expr>,
    /// Countersink angle in degrees (default 90).
    #[serde(default)]
    pub angle: Option<Expr>,
    /// For through holes, the head goes on the highest face unless this is set.
    #[serde(default)]
    pub flip: bool,
    #[serde(default)]
    pub pattern: Option<Pattern>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Solid {
    pub shape: SolidShape,
    pub material: String,
    /// The colour the user chose for this piece, `#rrggbb`. Wins over the material's catalog colour everywhere it is drawn.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    pub size: [Expr; 3],
    pub position: [Expr; 3],
    #[serde(default)]
    pub rotation: [f32; 3],
    #[serde(default)]
    pub holes: Vec<Hole>,
    #[serde(default)]
    pub fillet: Option<Expr>,
    #[serde(default)]
    pub chamfer: Option<Expr>,
    #[serde(default)]
    pub edges: EdgeSelect,
    #[serde(default)]
    pub profile: Vec<[Expr; 2]>,
    #[serde(default)]
    pub wall: Option<Expr>,
    /// Sweep: [x, y, z] points of the centre line, 3 to 32, relative to `position`.
    #[serde(default)]
    pub path: Vec<[Expr; 3]>,
    /// Sweep: true curves smoothly through the path points; false makes straight segments.
    #[serde(default)]
    pub smooth: bool,
    /// Sweep: the profile that travels along the path.
    #[serde(default)]
    pub section: Option<Section>,
    /// Loft: 2 to 8 cross-sections, each with its own `height`.
    #[serde(default)]
    pub sections: Vec<Section>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ResolvedHole {
    pub axis: Axis,
    pub position: [f32; 3],
    pub diameter: f32,
    pub depth: Option<f32>,
    #[serde(default)]
    pub purpose: String,
    #[serde(default)]
    pub style: HoleStyle,
    #[serde(default)]
    pub head_diameter: Option<f32>,
    #[serde(default)]
    pub head_depth: Option<f32>,
    #[serde(default)]
    pub angle: f32,
    #[serde(default)]
    pub flip: bool,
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
    pub chamfer: Option<f32>,
    #[serde(default)]
    pub edges: EdgeSelect,
    #[serde(default)]
    pub profile: Vec<[f32; 2]>,
    #[serde(default)]
    pub wall: Option<f32>,
    /// Sweep: centre line, shifted so its envelope is centred on x and z and sits on y = 0.
    #[serde(default)]
    pub path: Vec<[f32; 3]>,
    #[serde(default)]
    pub smooth: bool,
    #[serde(default)]
    pub section: Option<ResolvedSection>,
    /// Loft: sections with `height` counted from the lowest one.
    #[serde(default)]
    pub sections: Vec<ResolvedSection>,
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
pub const MAX_HOLES: usize = 200;

fn profile_crosses_itself(points: &[[f32; 2]]) -> bool {
    let n = points.len();
    let side = |a: [f32; 2], b: [f32; 2], c: [f32; 2]| (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    for i in 0..n {
        let (a, b) = (points[i], points[(i + 1) % n]);
        for j in (i + 1)..n {
            if j == i + 1 || (i == 0 && j == n - 1) {
                continue;
            }
            let (c, d) = (points[j], points[(j + 1) % n]);
            if side(a, b, c) * side(a, b, d) < 0.0 && side(c, d, a) * side(c, d, b) < 0.0 {
                return true;
            }
        }
    }
    false
}

fn pattern_positions(hole: &Hole, first: [f32; 3], axis: usize, value: &dyn Fn(&Expr) -> Result<f32, String>) -> Result<Vec<[f32; 3]>, String> {
    let Some(pattern) = &hole.pattern else { return Ok(vec![first]) };
    let count_of = |e: &Expr| -> Result<usize, String> {
        let c = value(e)?;
        if c.fract().abs() > 0.001 || !(2.0..=100.0).contains(&c) {
            return Err(format!("un patrón necesita un número entero de copias entre 2 y 100, pero se pidió {c}"));
        }
        Ok(c as usize)
    };
    match pattern {
        Pattern::Linear { count, step } => {
            let n = count_of(count)?;
            let step = [value(&step[0])?, value(&step[1])?, value(&step[2])?];
            if step.iter().all(|s| s.abs() < 0.01) {
                return Err("un patrón lineal necesita un paso distinto de cero".into());
            }
            Ok((0..n).map(|i| [0, 1, 2].map(|k| first[k] + step[k] * i as f32)).collect())
        }
        Pattern::Polar { count, center, sweep } => {
            let n = count_of(count)?;
            let center = [value(&center[0])?, value(&center[1])?, value(&center[2])?];
            let sweep = sweep.as_ref().map(value).transpose()?.unwrap_or(360.0);
            if sweep <= 0.0 || sweep > 360.0 {
                return Err("el arco de un patrón polar debe estar entre 0 y 360 grados".into());
            }
            let each = if (sweep - 360.0).abs() < 0.001 { sweep / n as f32 } else { sweep / (n - 1) as f32 };
            let (u, v) = ((axis + 1) % 3, (axis + 2) % 3);
            let (du, dv) = (first[u] - center[u], first[v] - center[v]);
            if du.hypot(dv) < 0.01 {
                return Err("en un patrón polar el agujero no puede estar en el centro del giro".into());
            }
            Ok((0..n)
                .map(|i| {
                    let (sin, cos) = (each * i as f32).to_radians().sin_cos();
                    let mut p = first;
                    p[u] = center[u] + du * cos - dv * sin;
                    p[v] = center[v] + du * sin + dv * cos;
                    p[u] = (p[u] * 100.0).round() / 100.0;
                    p[v] = (p[v] * 100.0).round() / 100.0;
                    p
                })
                .collect())
        }
    }
}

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

fn resolve_section(section: &Section, label: &str, value: &dyn Fn(&Expr) -> Result<f32, String>) -> Result<ResolvedSection, String> {
    let get = |e: &Option<Expr>| e.as_ref().map(value).transpose();
    let radius = get(&section.radius)?;
    let (mut width, mut thickness) = (get(&section.width)?, get(&section.thickness)?);
    let mut kind = section.kind;
    if kind == SectionKind::Circle || (radius.is_some() && width.is_none() && thickness.is_none()) {
        let Some(r) = radius.or(width.map(|w| w / 2.0)) else {
            return Err(format!("{label}: un círculo necesita radius"));
        };
        (width, thickness, kind) = (Some(r * 2.0), Some(r * 2.0), SectionKind::Ellipse);
    }
    let (Some(width), Some(thickness)) = (width, thickness) else {
        return Err(format!("{label} necesita width y thickness (o radius para un círculo)"));
    };
    if width <= 0.0 || thickness <= 0.0 || width > MAX_SIZE_MM || thickness > MAX_SIZE_MM {
        return Err(format!("{label}: width y thickness deben estar entre 0 y {MAX_SIZE_MM} mm, pero se pidió {width} × {thickness}"));
    }
    let corner = get(&section.corner_radius)?.unwrap_or(0.0);
    if corner < 0.0 || corner * 2.0 > width.min(thickness) + 0.001 {
        return Err(format!("{label}: corner_radius de {corner} mm no cabe en una sección de {width} × {thickness} mm (máximo la mitad del lado menor)"));
    }
    if kind == SectionKind::Ellipse && section.corner_radius.is_some() {
        return Err(format!("{label}: corner_radius solo sirve en secciones rect"));
    }
    let height = get(&section.height)?.unwrap_or(0.0);
    let offset = match &section.offset {
        Some([x, z]) => [value(x)?, value(z)?],
        None => [0.0, 0.0],
    };
    Ok(ResolvedSection { kind, width, thickness, corner_radius: corner, height, offset })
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
    if solid.shape == SolidShape::Revolve {
        if profile.len() < 3 || profile.len() > 64 {
            return Err("una pieza torneada necesita un perfil de 3 a 64 puntos [radio, altura]".into());
        }
        if profile.iter().any(|p| p[0] < 0.0) {
            return Err("en una pieza torneada el radio de cada punto del perfil no puede ser negativo".into());
        }
        let low = profile.iter().map(|p| p[1]).fold(f32::MAX, f32::min);
        let high = profile.iter().map(|p| p[1]).fold(f32::MIN, f32::max);
        let radius = profile.iter().map(|p| p[0]).fold(0.0, f32::max);
        if radius <= 0.0 {
            return Err("el perfil torneado necesita al menos un punto con radio mayor que 0".into());
        }
        if profile_crosses_itself(&profile) {
            return Err("el perfil torneado se cruza consigo mismo; ordena los puntos siguiendo el contorno sin cruzarlo".into());
        }
        for point in &mut profile {
            point[1] -= low;
        }
        size = [radius * 2.0, high - low, radius * 2.0];
    }
    if solid.shape == SolidShape::Cylinder {
        size[2] = size[0];
    }
    let mut path = Vec::new();
    let mut section = None;
    let mut sections = Vec::new();
    if solid.shape == SolidShape::Sweep {
        let mut raw = solid.path.iter().map(|p| vector(p)).collect::<Result<Vec<_>, String>>()?;
        if raw.len() < 3 || raw.len() > 32 {
            return Err(format!("un barrido necesita una trayectoria de 3 a 32 puntos [x, y, z], pero tiene {}", raw.len()));
        }
        let Some(profile_section) = &solid.section else {
            return Err("un barrido necesita section: el perfil (rect, ellipse o circle) que recorre la trayectoria".into());
        };
        let profile_section = resolve_section(profile_section, "la section del barrido", &value)?;
        let distance = |a: [f32; 3], b: [f32; 3]| (0..3).map(|k| (b[k] - a[k]).powi(2)).sum::<f32>().sqrt();
        if raw.windows(2).any(|w| distance(w[0], w[1]) < 0.5) {
            return Err("dos puntos seguidos de la trayectoria están a menos de 0.5 mm; separa los puntos o quita uno".into());
        }
        for w in raw.windows(3) {
            let (a, b) = ([0, 1, 2].map(|k| w[1][k] - w[0][k]), [0, 1, 2].map(|k| w[2][k] - w[1][k]));
            let dot: f32 = (0..3).map(|k| a[k] * b[k]).sum::<f32>() / (distance(w[0], w[1]) * distance(w[1], w[2]));
            if dot < -0.5 {
                return Err("la trayectoria da un giro de más de 120 grados en un solo punto; agrega puntos intermedios para que la curva sea más abierta".into());
            }
        }
        // A conservative envelope: the path plus half the larger side of the profile in every direction.
        let pad = profile_section.width.max(profile_section.thickness) / 2.0;
        let low = [0, 1, 2].map(|k| raw.iter().map(|p| p[k]).fold(f32::MAX, f32::min));
        let high = [0, 1, 2].map(|k| raw.iter().map(|p| p[k]).fold(f32::MIN, f32::max));
        let shift = [(low[0] + high[0]) / 2.0, low[1] - pad, (low[2] + high[2]) / 2.0];
        for point in &mut raw {
            *point = [0, 1, 2].map(|k| ((point[k] - shift[k]) * 100.0).round() / 100.0);
        }
        size = [high[0] - low[0] + 2.0 * pad, high[1] - low[1] + 2.0 * pad, high[2] - low[2] + 2.0 * pad];
        path = raw;
        section = Some(profile_section);
    }
    if solid.shape == SolidShape::Loft {
        if solid.sections.len() < 2 || solid.sections.len() > 8 {
            return Err(format!("un loft necesita de 2 a 8 secciones, pero tiene {}", solid.sections.len()));
        }
        for (i, s) in solid.sections.iter().enumerate() {
            if s.height.is_none() {
                return Err(format!("la sección {} del loft necesita height (altura en y)", i + 1));
            }
            sections.push(resolve_section(s, &format!("la sección {} del loft", i + 1), &value)?);
        }
        if sections.windows(2).any(|w| w[1].height - w[0].height < 0.5) {
            return Err("las secciones del loft deben ir de abajo hacia arriba, cada una al menos 0.5 mm más alta que la anterior".into());
        }
        let base = sections[0].height;
        let mut reach = [0.0_f32; 2];
        for s in &mut sections {
            s.height -= base;
            reach[0] = reach[0].max(s.offset[0].abs() + s.width / 2.0);
            reach[1] = reach[1].max(s.offset[1].abs() + s.thickness / 2.0);
        }
        size = [reach[0] * 2.0, sections[sections.len() - 1].height, reach[1] * 2.0];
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
        return Err("una pieza admite como máximo 40 definiciones de agujero (un patrón cuenta como una)".into());
    }
    let mut holes = Vec::new();
    for hole in &solid.holes {
        let at = vector(&hole.position)?;
        let diameter = value(&hole.diameter)?;
        let depth = hole.depth.as_ref().map(value).transpose()?;
        if diameter <= 0.0 || depth.is_some_and(|d| d <= 0.0) {
            return Err("el diámetro y la profundidad de un agujero deben ser positivos".into());
        }
        let head_diameter = hole.head_diameter.as_ref().map(value).transpose()?;
        let head_depth = hole.head_depth.as_ref().map(value).transpose()?;
        let angle = hole.angle.as_ref().map(value).transpose()?.unwrap_or(90.0);
        let thickness = size[hole.axis.index()];
        let reach = depth.unwrap_or(thickness);
        match hole.style {
            HoleStyle::Plain => {
                if head_diameter.is_some() || head_depth.is_some() {
                    return Err("head_diameter y head_depth solo sirven en agujeros avellanados o con caja (style countersink o counterbore)".into());
                }
            }
            HoleStyle::Countersink | HoleStyle::Counterbore => {
                let Some(head) = head_diameter else {
                    return Err("un agujero avellanado o con caja necesita head_diameter".into());
                };
                if head <= diameter {
                    return Err(format!("head_diameter ({head} mm) debe ser mayor que el diámetro del agujero ({diameter} mm)"));
                }
                let head_cut = if hole.style == HoleStyle::Countersink {
                    if !(30.0..=140.0).contains(&angle) {
                        return Err("el ángulo del avellanado debe estar entre 30 y 140 grados".into());
                    }
                    (head - diameter) / 2.0 / (angle.to_radians() / 2.0).tan()
                } else {
                    match head_depth {
                        Some(d) if d > 0.0 => d,
                        _ => return Err("un agujero con caja necesita head_depth mayor que 0".into()),
                    }
                };
                if head_cut >= reach - 0.01 {
                    return Err(format!(
                        "la cabeza del agujero ({head_cut:.1} mm de profundidad) no cabe en {reach:.1} mm de material; hazla más pequeña o la pieza más gruesa"
                    ));
                }
            }
        }
        let copies = pattern_positions(hole, at, hole.axis.index(), &value)?;
        for at in copies {
            let limits = [(-size[0] / 2.0, size[0] / 2.0), (0.0, size[1]), (-size[2] / 2.0, size[2] / 2.0)];
            let footprint = if hole.style == HoleStyle::Plain { diameter } else { head_diameter.unwrap_or(diameter) };
            for axis in 0..3 {
                let (low, high) = limits[axis];
                if axis != hole.axis.index() && (at[axis] - footprint / 2.0 < low - 0.01 || at[axis] + footprint / 2.0 > high + 0.01) {
                    return Err(format!(
                        "un agujero de {footprint} mm en {at:?} se sale del borde de la pieza; las posiciones se miden desde el centro de su base"
                    ));
                }
            }
            if holes.len() >= MAX_HOLES {
                return Err(format!("una pieza admite como máximo {MAX_HOLES} agujeros contando los patrones"));
            }
            holes.push(ResolvedHole {
                axis: hole.axis,
                position: at,
                diameter,
                depth,
                purpose: hole.purpose.clone(),
                style: hole.style,
                head_diameter,
                head_depth,
                angle,
                flip: hole.flip,
            });
        }
    }
    let fillet = solid.fillet.as_ref().map(value).transpose()?.filter(|f| *f > 0.0);
    let chamfer = solid.chamfer.as_ref().map(value).transpose()?.filter(|f| *f > 0.0);
    if fillet.is_some() && chamfer.is_some() {
        return Err("usa redondeo (fillet) o chaflán (chamfer) en una pieza, no los dos a la vez".into());
    }
    if let Some(c) = chamfer {
        let smallest = size.iter().copied().fold(f32::MAX, f32::min);
        if c * 2.0 >= smallest {
            return Err(format!("un chaflán de {c} mm no cabe en una pieza cuyo lado más corto mide {smallest} mm"));
        }
    }
    Ok(Resolved { size, position, holes, fillet, chamfer, edges: solid.edges, profile, wall, path, smooth: solid.smooth, section, sections })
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
