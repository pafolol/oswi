use crate::{Step, made_parts};
use anyhow::Result;
use oswi_catalog::{Catalog, FastenerKind, Form};
use oswi_core::{Finding, ProductGraph, Severity};
use serde::{Deserialize, Serialize};
use std::path::Path;

pub const TOOLS: [(&str, &str); 12] = [
    ("drill", "Drill"),
    ("saw", "Saw"),
    ("countersink", "Countersink bit"),
    ("clamps", "Clamps"),
    ("square", "Square"),
    ("mallet", "Mallet"),
    ("hole_saw", "Hole saw"),
    ("hacksaw", "Hacksaw"),
    ("metal_file", "Metal file"),
    ("spanner", "Spanner"),
    ("fabric_scissors", "Fabric scissors"),
    ("sewing", "Sewing machine or needle"),
];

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
        clean.tools.retain(|t| TOOLS.iter().any(|(id, _)| id == t));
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
        let mut add = |name: &str, instead: &str| out.push(Missing { name: name.into(), instead: instead.into() });
        if !self.has("drill") && needs(&|t| t == "Drill" || t == "Screwdriver bit") {
            add("Drill", "Borrow one; there is no good way around it.");
        }
        if !self.has("saw") && !self.store_cuts && needs(&|t| t == "Saw") {
            add("Saw", "Or ask the store to cut the pieces for you.");
        }
        if !self.has("countersink") && needs(&|t| t == "Countersink bit") {
            add("Countersink bit", "They are cheap. Without one the screw heads stick out.");
        }
        if !self.has("hole_saw") && needs(&|t| t.ends_with("hole saw")) {
            add("Hole saw", "Or skip the large cable hole.");
        }
        if !self.has("square") && needs(&|t| t == "Square") {
            add("Square", "A large book has a corner square enough to check with.");
        }
        if !self.has("mallet") && needs(&|t| t == "Mallet") {
            add("Mallet", "A hammer with a scrap of wood in between works too.");
        }
        if !self.has("clamps") && needs(&|t| t == "Clamps or a helper") {
            add("Clamps", "A second person can hold the pieces instead.");
        }
        if !self.has("hacksaw") && !self.store_cuts && needs(&|t| t == "Hacksaw") {
            add("Hacksaw", "Or ask the metal supplier to cut the pieces for you.");
        }
        if !self.has("metal_file") && needs(&|t| t == "Metal file") {
            add("Metal file", "Coarse sandpaper works, more slowly.");
        }
        if !self.has("spanner") && needs(&|t| t == "Spanner") {
            add("Spanner", "Pliers can hold a nut in a pinch.");
        }
        if !self.has("fabric_scissors") && needs(&|t| t == "Fabric scissors") {
            add("Fabric scissors", "Any very sharp scissors will do.");
        }
        if !self.has("sewing") && needs(&|t| t == "Sewing machine or needle") {
            add("Sewing machine or needle", "A tailor or a friend with a machine can sew the seams.");
        }
        if self.printer_bed_mm.is_none() && needs(&|t| t == "3D printer") {
            add("3D printer", "Send the STL files to a print service or a makerspace.");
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
                        message: format!("{} is {long:.0} × {short:.0} × {flat:.0} mm, too big for your {x:.0} × {y:.0} × {z:.0} mm printer.", part.name),
                        suggestion: "Make it smaller or split it into pieces that fit.".into(),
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
                message: "This design uses glued dowel joints, which are hard to get tight without clamps.".into(),
                suggestion: "Use screws instead, or borrow clamps.".into(),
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
        let owned: Vec<&str> = TOOLS.iter().filter(|(id, _)| self.has(id)).map(|(_, name)| *name).collect();
        let not: Vec<&str> = TOOLS.iter().filter(|(id, _)| !self.has(id)).map(|(_, name)| *name).collect();
        let list = |v: &[&str]| if v.is_empty() { "nothing".to_string() } else { v.join(", ") };
        let printer = match self.printer_bed_mm {
            Some([x, y, z]) => format!("Has a 3D printer with a {x:.0} x {y:.0} x {z:.0} mm build volume; every printed part must fit it."),
            None => "Has no 3D printer.".into(),
        };
        let cuts = if self.store_cuts { "A store can make straight cuts for them." } else { "No store cutting service." };
        let mut rules = Vec::new();
        if !self.has("clamps") || !self.has("mallet") {
            rules.push("Use screws, not dowels, because dowel joints need clamps and a mallet.");
        }
        if !self.has("hole_saw") {
            rules.push("Do not add large round holes such as cable grommets.");
        }
        if !self.has("saw") {
            rules.push("Only use straight cuts that a store can make.");
        }
        Some(format!("The user owns: {}. Does not own: {}. {printer} {cuts} {}", list(&owned), list(&not), rules.join(" ")))
    }
}
