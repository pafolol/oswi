# Basic parts

Built and re-imported with Blender 5.2.2. Bounds checked to 0.02 mm, pin positions to 0.015 mm (breadboard slot centers within 0.19 mm of metal). All previews render the imported GLBs.

Rebuild from the repository root with `blender -b --python-exit-code 1 -P assets/models/basic-parts/scripts/build.py`. Append `-- <id>` to rebuild one part.

| ID | Triangles | GLB bytes | Variant and uncertainty |
|---|---:|---:|---|
| resistor-220 | 2676 | 66408 | Original catalog preserved. Leads trimmed to the 10 mm catalog span. Gold band denotes ±5%. |
| resistor-1k | 2676 | 66608 | Original catalog preserved. Leads trimmed to the 10 mm catalog span. Gold band denotes ±5%. |
| resistor-2k | 2676 | 66408 | Original catalog preserved. Leads trimmed to the 10 mm catalog span. Gold band denotes ±5%. |
| transistor | 2072 | 87848 | Flat face toward observer, leads downward, left to right E-B-C. Generic 2N3904 TO-92 outline. |
| breadboard | 7598 | 381832 | Generic 170-contact, rail-free board on 2.54 mm pitch. Pin centers are in the contact slots. Internal five-way bus strips are described in the catalog. |
| jumper-wires | 11508 | 325832 | Three short formed male-to-male jumpers. Colors and bends are illustrative. Each same-color pair is continuous. |
| capacitor | 2551 | 118924 | Generic 47 µF / 16 V radial can with trimmed leads. Dimensions vary by series. |
| diode | 4864 | 374460 | DO-41 1N4007 with trimmed axial leads. Banded end is K. |
