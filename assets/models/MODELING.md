# Modeling spec

OSWI is a macOS design tool where people watch physical products being assembled in a 3D view, in a bright white studio. These models should make it feel premium. The quality bar is `assets/models/previews/esp32-hero.png`; its source scripts are in `assets/models/scripts/`.

## Output, one folder per component

`assets/models/<batch>/<id>/`

- `<id>.glb` — textures embedded, no Draco or other compression that needs a decoder
- `catalog.json` — one catalog entry (see below)
- `preview.png` — a nicely lit three-quarter render on a light background, about 1200 px wide

Put generation scripts in `assets/models/<batch>/scripts/`. After finishing each component, add a line to `assets/models/<batch>/STATUS.md`: id, triangle count, file size, and anything that is uncertain or does not match the real part. Finish one component completely before starting the next, so partial work is usable.

## Coordinates

Millimetres, Y up, origin at the centre of the part's base. 1 Blender unit = 1 mm. With the glTF exporter's +Y up conversion, app (x, y, z) is Blender (x, -z, y).

## Catalog entry

Same schema as the entries in `assets/catalog/components.json`; the Rust types are in `crates/oswi-catalog/src/lib.rs`.

- Components already in that file: keep `id`, `dimensions_mm` and every pin name, kind and position exactly. The model must fit them, because the app draws wires to those coordinates. Copy the entry into `catalog.json` unchanged. Report mismatches with the real part in STATUS.md instead of changing them.
- New components: write the entry with the real part's pinout and dimensions as best you know them, `"verification": "unverified"`. Do not invent a pinout you are unsure of without saying so in STATUS.md. Pin positions must match the pins in your model. `geometry` is a short list of boxes and cylinders used as a fallback.
- For boards the Arduino toolchain can compile, set `fqbn`: `arduino:avr:uno`, `arduino:avr:nano`, `arduino:avr:mega`, `esp32:esp32:esp32s3`, `esp32:esp32:esp32c3`. Omit it for anything else.

## Quality

Model the real part's recognisable features: board thickness and mounting holes, silkscreen with the pin labels, chips with leg detail, connectors, metal cans, plastic housings with bevels so edges catch light. PBR materials with metalness and roughness. Blender procedural nodes do not export, so bake or paint into image textures. Make everything yourself: no downloaded or generated third-party assets, and no manufacturer logos.

## Budget

Boards: under 3 MB and 60k triangles, textures up to 1024 px (2048 for a board top). Other parts: under 1.5 MB and 30k triangles, textures up to 1024 px.

## Verify

Re-import each GLB in a scratch scene and check its bounding box and pin positions against `catalog.json`. Look at your own render and fix what looks like a placeholder.

## Do not

Edit anything outside your batch folder, edit `assets/catalog/components.json`, or commit to git.
