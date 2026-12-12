use crate::{Step, made_parts};
use anyhow::Result;
use oswi_catalog::{Catalog, FastenerKind, Form};
use oswi_core::{Finding, ProductGraph, Severity};
use serde::{Deserialize, Serialize};
use std::path::Path;

/// `(id, Spanish name, English store search)`. Stores are US ones, so searches are in English.
pub const TOOLS: [(&str, &str, &str); 12] = [
    ("drill", "Taladro", "cordless drill driver"),
    ("saw", "Sierra", "hand saw wood"),
    ("countersink", "Broca avellanadora", "countersink drill bit"),
    ("clamps", "Prensas", "bar clamp"),
    ("square", "Escuadra", "try square"),
    ("mallet", "Mazo", "rubber mallet"),
    ("hole_saw", "Sierra de copa", "hole saw kit"),
    ("hacksaw", "Sierra para metal", "hacksaw"),
    ("metal_file", "Lima para metal", "metal file"),
    ("spanner", "Llave de tuercas", "combination wrench set"),
    ("fabric_scissors", "Tijeras para tela", "fabric scissors"),
    ("sewing", "Máquina de coser o aguja", "sewing machine"),
];

/// The English store search for a tool id; `None` for anything not in `TOOLS`, except the printer
/// (not a `TOOLS` entry, since it is saved as `printer_bed_mm`).
pub fn tool_search(id: &str) -> Option<&'static str> {
    if id == "printer" {
        return Some("3d printer");
    }
    TOOLS.iter().find(|(tool, _, _)| *tool == id).map(|(_, _, search)| *search)
}

/// 3D printer settings the user can edit. Every field left empty falls back to a documented
/// default that is NOT verified against a primary source (see `DEFAULTS_NOTE`): the app says so
/// in the findings it produces, and the user is expected to put in the numbers of their printer.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct PrinterProfile {
    pub nozzle_mm: Option<f32>,
    pub layer_height_mm: Option<f32>,
    /// Catalog id of the filament they print with, for example "filament-pla".
    pub material: Option<String>,
    /// Extra diameter added to a hole that receives a shaft, bearing or screw.
    pub clearance_mm: Option<f32>,
    /// Linear shrink of the material, percent; the printed part is scaled up by it. 0 = no compensation.
    pub shrink_percent: Option<f32>,
    /// Faces tilted more than this from vertical need support.
    pub overhang_deg: Option<f32>,
    pub min_wall_mm: Option<f32>,
    pub max_bridge_mm: Option<f32>,
}

/// Where the defaults come from. Primary sources could not be fetched (Prusa's knowledge base
/// pages returned 404 or no text), so the values below are common community starting points.
pub const DEFAULTS_NOTE: &str = "Valores por defecto sin verificar con una fuente primaria. Son reglas prácticas de la comunidad que aparecen en resultados de búsqueda (no se leyeron las páginas completas, así que ninguna cifra está confirmada): 0.4 mm de boquilla y 0.2 mm de capa como valores habituales, 45° de voladizo, 0.2 mm de holgura (se citan 0.15-0.40 mm según el ajuste) y 10 mm de puente (este último sin fuente alguna). La pared mínima es 2 perímetros de boquilla. Pon aquí los de tu impresora.";

/// The numbers the print checks and the CAD worker actually use.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct PrintSettings {
    pub bed_mm: Option<[f32; 3]>,
    pub nozzle_mm: f32,
    pub layer_height_mm: f32,
    pub clearance_mm: f32,
    pub shrink_percent: f32,
    pub overhang_deg: f32,
    pub min_wall_mm: f32,
    pub max_bridge_mm: f32,
    /// Names of the fields that came from the unverified defaults.
    pub defaulted: Vec<String>,
}

impl Default for PrintSettings {
    fn default() -> Self {
        PrinterProfile::default().resolve(None)
    }
}

impl PrinterProfile {
    pub fn resolve(&self, bed: Option<[f32; 3]>) -> PrintSettings {
        let mut defaulted = Vec::new();
        let mut pick = |name: &str, value: Option<f32>, low: f32, high: f32, default: f32| match value.filter(|v| v.is_finite() && *v >= low && *v <= high) {
            Some(v) => v,
            None => {
                defaulted.push(name.to_owned());
                default
            }
        };
        let nozzle_mm = pick("nozzle_mm", self.nozzle_mm, 0.1, 2.0, 0.4);
        let layer_height_mm = pick("layer_height_mm", self.layer_height_mm, 0.04, 1.0, 0.2);
        let clearance_mm = pick("clearance_mm", self.clearance_mm, 0.0, 2.0, 0.2);
        let shrink_percent = pick("shrink_percent", self.shrink_percent, 0.0, 5.0, 0.0);
        let overhang_deg = pick("overhang_deg", self.overhang_deg, 10.0, 80.0, 45.0);
        let min_wall_mm = pick("min_wall_mm", self.min_wall_mm, 0.1, 10.0, 2.0 * nozzle_mm);
        let max_bridge_mm = pick("max_bridge_mm", self.max_bridge_mm, 1.0, 200.0, 10.0);
        PrintSettings { bed_mm: bed, nozzle_mm, layer_height_mm, clearance_mm, shrink_percent, overhang_deg, min_wall_mm, max_bridge_mm, defaulted }
    }
}

/// What the user owns, so designs and instructions can fit it.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Workshop {
    pub configured: bool,
    pub tools: Vec<String>,
    pub printer_bed_mm: Option<[f32; 3]>,
    pub store_cuts: bool,
    pub printer: PrinterProfile,
}

#[derive(Debug, Clone, Serialize)]
pub struct Missing {
    pub id: String,
    pub name: String,
    pub instead: String,
}

impl Workshop {
    pub fn load(path: &Path) -> Workshop {
        std::fs::read_to_string(path).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default()
    }

    pub fn save(&self, path: &Path) -> Result<()> {
        let mut clean = self.clone();
        clean.configured = true;
        clean.tools.retain(|t| TOOLS.iter().any(|(id, _, _)| id == t));
        clean.printer_bed_mm = clean.printer_bed_mm.filter(|bed| bed.iter().all(|v| v.is_finite() && *v > 10.0 && *v < 2000.0));
        // Out-of-range numbers are dropped so they resolve to the flagged defaults.
        let settings = clean.printer.resolve(None);
        let kept = |name: &str| !settings.defaulted.iter().any(|d| d == name);
        let p = &mut clean.printer;
        for (name, field) in [("nozzle_mm", &mut p.nozzle_mm), ("layer_height_mm", &mut p.layer_height_mm), ("clearance_mm", &mut p.clearance_mm), ("shrink_percent", &mut p.shrink_percent), ("overhang_deg", &mut p.overhang_deg), ("min_wall_mm", &mut p.min_wall_mm), ("max_bridge_mm", &mut p.max_bridge_mm)] {
            if !kept(name) {
                *field = None;
            }
        }
        p.material = p.material.take().filter(|m| m.starts_with("filament-"));
        std::fs::write(path, serde_json::to_vec_pretty(&clean)?)?;
        Ok(())
    }

    pub fn print_settings(&self) -> PrintSettings {
        self.printer.resolve(self.printer_bed_mm)
    }

    fn has(&self, id: &str) -> bool {
        self.tools.iter().any(|t| t == id)
    }

    /// Tools the build steps ask for that the user said they don't have.
    pub fn missing(&self, steps: &[Step]) -> Vec<Missing> {
        if !self.configured {
            return Vec::new();
        }
        let needs = |wanted: &dyn Fn(&str) -> bool| steps.iter().flat_map(|s| &s.tools).any(|t| wanted(t));
        let mut out = Vec::new();
        let mut add = |id: &str, instead: &str| {
            // The printer isn't a TOOLS entry (it has a bed size instead), so it keeps its own name.
            let name = TOOLS.iter().find(|(tool, _, _)| *tool == id).map_or("Impresora 3D", |(_, name, _)| *name);
            out.push(Missing { id: id.into(), name: name.into(), instead: instead.into() })
        };
        if !self.has("drill") && needs(&|t| t == "Taladro" || t == "Punta de destornillador") {
            add("drill", "Pídelo prestado; no hay una buena forma de evitarlo.");
        }
        if !self.has("saw") && !self.store_cuts && needs(&|t| t == "Sierra") {
            add("saw", "O pide en la tienda que te corten las piezas.");
        }
        if !self.has("countersink") && needs(&|t| t == "Broca avellanadora") {
            add("countersink", "Son baratas. Sin una, las cabezas de los tornillos quedan salidas.");
        }
        if !self.has("hole_saw") && needs(&|t| t.starts_with("Sierra de copa")) {
            add("hole_saw", "O sáltate el agujero grande para cables.");
        }
        if !self.has("square") && needs(&|t| t == "Escuadra") {
            add("square", "Un libro grande tiene una esquina lo bastante recta para revisar.");
        }
        if !self.has("mallet") && needs(&|t| t == "Mazo") {
            add("mallet", "Un martillo con un trozo de madera de por medio también sirve.");
        }
        if !self.has("clamps") && needs(&|t| t == "Prensas o un ayudante") {
            add("clamps", "Otra persona puede sostener las piezas.");
        }
        if !self.has("hacksaw") && !self.store_cuts && needs(&|t| t == "Sierra para metal") {
            add("hacksaw", "O pide al proveedor de metales que te corte las piezas.");
        }
        if !self.has("metal_file") && needs(&|t| t == "Lima para metal") {
            add("metal_file", "Una lija gruesa sirve, pero tarda más.");
        }
        if !self.has("spanner") && needs(&|t| t == "Llave de tuercas") {
            add("spanner", "Unas pinzas de presión pueden sujetar una tuerca si no hay otra opción.");
        }
        if !self.has("fabric_scissors") && needs(&|t| t == "Tijeras para tela") {
            add("fabric_scissors", "Cualquier tijera muy filosa sirve.");
        }
        if !self.has("sewing") && needs(&|t| t == "Máquina de coser o aguja") {
            add("sewing", "Un sastre o un amigo con máquina puede coser las costuras.");
        }
        if self.printer_bed_mm.is_none() && needs(&|t| t == "Impresora 3D") {
            add("printer", "Manda los archivos STL a un servicio de impresión o a un taller maker.");
        }
        out
    }

    pub fn check(&self, graph: &ProductGraph, catalog: &Catalog) -> Vec<Finding> {
        let mut out = Vec::new();
        if !self.configured {
            return out;
        }
        if let Some([x, y, z]) = self.printer_bed_mm {
            for (part, material) in made_parts(graph, catalog) {
                let Some(r) = &part.resolved else { continue };
                if material.form != Form::Filament {
                    continue;
                }
                let mut size = r.size;
                size.sort_by(f32::total_cmp);
                let [flat, short, long] = size;
                if long > x.max(y) || short > x.min(y) || flat > z {
                    let suggestion = match crate::cad::split_to_fit([long.into(), short.into(), flat.into()], [x, y, z]) {
                        Some(plan) => format!(
                            "Divídela en {} piezas con {} corte(s) perpendicular(es) a su lado largo ({:.0} mm), a {} mm de un extremo, y únelas con pegamento o espigas. También puedes hacerla más pequeña.",
                            plan.pieces,
                            plan.cuts_mm.len(),
                            plan.length_mm,
                            plan.cuts_mm.iter().map(|c| format!("{c:.0}")).collect::<Vec<_>>().join(" y ")
                        ),
                        None => "Hazla más pequeña o divídela en piezas que quepan.".into(),
                    };
                    out.push(Finding {
                        rule: "printer_too_small".into(),
                        severity: Severity::Error,
                        message: format!("{} mide {long:.0} × {short:.0} × {flat:.0} mm, es demasiado grande para tu impresora de {x:.0} × {y:.0} × {z:.0} mm.", part.name),
                        suggestion,
                        parts: vec![part.id.clone()],
                    });
                }
            }
        }
        let dowelled = graph
            .joints
            .iter()
            .any(|j| j.hardware.as_deref().and_then(|id| catalog.material(id)).and_then(|m| m.drilling.as_ref()).is_some_and(|d| d.kind == FastenerKind::Dowel));
        if dowelled && !self.has("clamps") {
            out.push(Finding {
                rule: "dowels_without_clamps".into(),
                severity: Severity::Warning,
                message: "Este diseño usa uniones con tarugos pegados, que son difíciles de apretar bien sin prensas.".into(),
                suggestion: "Usa tornillos en su lugar, o pide prestadas unas prensas.".into(),
                parts: Vec::new(),
            });
        }
        out
    }

    /// A plain description for the agents. `None` until the user has filled it in.
    pub fn describe(&self) -> Option<String> {
        if !self.configured {
            return None;
        }
        let owned: Vec<&str> = TOOLS.iter().filter(|(id, _, _)| self.has(id)).map(|(_, name, _)| *name).collect();
        let not: Vec<&str> = TOOLS.iter().filter(|(id, _, _)| !self.has(id)).map(|(_, name, _)| *name).collect();
        let list = |v: &[&str]| if v.is_empty() { "nada".to_string() } else { v.join(", ") };
        let printer = match self.printer_bed_mm {
            Some([x, y, z]) => {
                let p = self.print_settings();
                let flag = if p.defaulted.is_empty() { "" } else { " (algunos valores son por defecto sin verificar)" };
                format!(
                    "Tiene una impresora 3D con un volumen de impresión de {x:.0} x {y:.0} x {z:.0} mm; toda pieza impresa debe caber en él. Boquilla {} mm, capa {} mm, holgura de agujeros {} mm, pared mínima {} mm, voladizo máximo {}° respecto a la vertical{flag}.",
                    p.nozzle_mm, p.layer_height_mm, p.clearance_mm, p.min_wall_mm, p.overhang_deg
                )
            }
            None => "No tiene impresora 3D.".into(),
        };
        let cuts = if self.store_cuts { "Una tienda puede hacerle cortes rectos." } else { "No tiene servicio de corte en tienda." };
        let mut rules = Vec::new();
        if !self.has("clamps") || !self.has("mallet") {
            rules.push("Usa tornillos, no tarugos, porque las uniones con tarugos necesitan prensas y un mazo.");
        }
        if !self.has("hole_saw") {
            rules.push("No agregues agujeros redondos grandes, como los de los pasacables.");
        }
        if !self.has("saw") {
            rules.push("Usa solo cortes rectos, de los que puede hacer una tienda.");
        }
        Some(format!("El usuario tiene: {}. No tiene: {}. {printer} {cuts} {}", list(&owned), list(&not), rules.join(" ")))
    }
}
