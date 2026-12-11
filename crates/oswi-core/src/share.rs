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
}

impl SharedDesign {
    pub fn new(name: &str, prompt: &str, graph: ProductGraph) -> Self {
        Self {
            format: SHARE_FORMAT.into(),
            version: SHARE_VERSION,
            name: name.into(),
            prompt: prompt.into(),
            graph,
        }
    }

    /// Rejects files that aren't a design this build understands.
    pub fn check(&self) -> Result<(), String> {
        if self.format != SHARE_FORMAT {
            return Err("this link is not an OSWI design".into());
        }
        if self.version > SHARE_VERSION {
            return Err("this design was made with a newer OSWI; update the app to open it".into());
        }
        let name = self.name.trim();
        if name.is_empty() || name.len() > 200 {
            return Err("the design needs a name of 1 to 200 characters".into());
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
        assert!(other.check().is_err());

        let mut newer = back.clone();
        newer.version = SHARE_VERSION + 1;
        assert!(newer.check().is_err());

        let mut blank = back;
        blank.name = "  ".into();
        assert!(blank.check().is_err());
    }
}
