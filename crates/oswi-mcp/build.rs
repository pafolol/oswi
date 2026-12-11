//! Packs the ready-made 3D catalog in `assets/library` into the program.

use std::fmt::Write as _;
use std::path::PathBuf;

fn main() {
    let library = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap()).join("../../assets/library");
    println!("cargo:rerun-if-changed={}", library.display());
    let mut keys: Vec<String> = std::fs::read_dir(&library)
        .map(|files| {
            files
                .flatten()
                .filter_map(|f| f.file_name().to_str()?.strip_suffix(".glb").map(str::to_owned))
                .filter(|key| library.join(format!("{key}.json")).is_file())
                .collect()
        })
        .unwrap_or_default();
    keys.sort();

    // Only the descriptions: the interface loads the shapes itself.
    let mut code = String::from("pub static BUILTIN: &[(&str, &str)] = &[\n");
    for key in keys {
        let info = library.join(format!("{key}.json")).display().to_string();
        writeln!(code, "    ({key:?}, include_str!({info:?})),").unwrap();
    }
    code.push_str("];\n");
    std::fs::write(PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("library.rs"), code).unwrap();
}
