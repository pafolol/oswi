//! The JSON a shared design travels as: uploaded by the desktop app, served at
//! `https://<share host>/p/<id>.json`, and read by the desktop importer, the iOS viewer and the web page.

use crate::graph::ProductGraph;
use serde::{Deserialize, Serialize};

pub const SHARE_FORMAT: &str = "oswi.design";
pub const SHARE_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SharedDesign {
    pub format: String,
    pub version: u32,
    pub name: String,
    #[serde(default)]
    pub prompt: String,
    pub graph: ProductGraph,
    /// Assembly steps in build order, so a phone can walk through the build. Absent in older links.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub guide: Vec<SharedStep>,
}

/// One assembly step: the parts (graph part ids) that get put in place or joined in it.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SharedStep {
    pub title: String,
    #[serde(default)]
    pub details: String,
    #[serde(default)]
    pub parts: Vec<String>,
}

impl SharedDesign {
    pub fn new(name: &str, prompt: &str, graph: ProductGraph) -> Self {
        Self {
            format: SHARE_FORMAT.into(),
            version: SHARE_VERSION,
            name: name.into(),
            prompt: prompt.into(),
            graph,
            guide: Vec::new(),
        }
    }

    /// Rejects files that aren't a design this build understands.
    pub fn check(&self) -> Result<(), String> {
        if self.format != SHARE_FORMAT {
            return Err("este enlace no es un diseño de OSWI".into());
        }
        if self.version > SHARE_VERSION {
            return Err("este diseño se hizo con una versión más nueva de OSWI; actualiza la app para abrirlo".into());
        }
        let name = self.name.trim();
        if name.is_empty() || name.len() > 200 {
            return Err("el diseño necesita un nombre de 1 a 200 caracteres".into());
        }
        if serde_json::to_vec(self).map_or(true, |bytes| bytes.len() > crate::community::MAX_DESIGN_BYTES) {
            return Err("este diseño pesa más de 1 MB y no se puede importar".into());
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_and_checks() {
        let design = SharedDesign::new("Rover", "a small rover", ProductGraph::default());
        let json = serde_json::to_string(&design).unwrap();
        let back: SharedDesign = serde_json::from_str(&json).unwrap();
        assert_eq!(back.name, "Rover");
        assert!(back.check().is_ok());

        let mut other = back.clone();
        other.format = "something".into();
        assert_eq!(other.check().unwrap_err(), "este enlace no es un diseño de OSWI");

        let mut newer = back.clone();
        newer.version = SHARE_VERSION + 1;
        assert!(newer.check().is_err());

        let mut huge = back.clone();
        huge.prompt = "x".repeat(crate::community::MAX_DESIGN_BYTES);
        assert!(huge.check().is_err());

        let mut blank = back;
        blank.name = "  ".into();
        assert!(blank.check().is_err());
    }

    #[test]
    fn guide_is_optional_and_round_trips() {
        let graph = serde_json::to_string(&ProductGraph::default()).unwrap();
        let old = format!(r#"{{"format":"oswi.design","version":1,"name":"Rover","graph":{graph}}}"#);
        let design: SharedDesign = serde_json::from_str(&old).unwrap();
        assert!(design.guide.is_empty());
        let bare = format!(r#"{{"format":"oswi.design","version":1,"name":"Rover","graph":{graph},"guide":[{{"title":"Revisa"}}]}}"#);
        let step = &serde_json::from_str::<SharedDesign>(&bare).unwrap().guide[0];
        assert!(step.details.is_empty() && step.parts.is_empty());
        assert!(!serde_json::to_string(&design).unwrap().contains("guide"));

        let mut with = design;
        with.guide.push(SharedStep {
            title: "Une la tapa".into(),
            details: "Atornilla.".into(),
            parts: vec!["lid".into()],
        });
        let back: SharedDesign =
            serde_json::from_str(&serde_json::to_string(&with).unwrap()).unwrap();
        assert_eq!(back.guide.len(), 1);
        assert_eq!(back.guide[0].title, "Une la tapa");
        assert_eq!(back.guide[0].parts, ["lid"]);
    }
}
