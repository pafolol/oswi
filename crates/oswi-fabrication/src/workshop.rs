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

/// What the user owns, so designs and instructions can fit it.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Workshop {
    pub configured: bool,
    pub tools: Vec<String>,
    pub printer_bed_mm: Option<[f32; 3]>,
    pub store_cuts: bool,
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
        std::fs::write(path, serde_json::to_vec_pretty(&clean)?)?;
        Ok(())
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
                    out.push(Finding {
                        rule: "printer_too_small".into(),
                        severity: Severity::Error,
                        message: format!("{} mide {long:.0} × {short:.0} × {flat:.0} mm, es demasiado grande para tu impresora de {x:.0} × {y:.0} × {z:.0} mm.", part.name),
                        suggestion: "Hazla más pequeña o divídela en piezas que quepan.".into(),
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
            Some([x, y, z]) => format!("Tiene una impresora 3D con un volumen de impresión de {x:.0} x {y:.0} x {z:.0} mm; toda pieza impresa debe caber en él."),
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
