# Batch 6 · Controls

Original models built in Blender 5.2.2. The dimensions below are full envelopes in app X × Y × Z, in millimetres. Y is vertical. Catalog reference: OSWI main at `2dd7cc0`.

| Component | Envelope (mm) | Pins | Triangles | GLB bytes | Modeled variant and assumptions |
| --- | --- | ---: | ---: | ---: | --- |
| push-button | 6 × 5 × 6 | 2 | 3,988 | 169,596 | Copied the existing catalog entry unchanged. Its two contacts sit at the base midpoint of opposing sides. The model uses two flush SMT tabs to fit those anchors. Common four-legged tactile switches have a different footprint. |
| toggle-switch | 9.9 × 29.294 × 13.2 | 3 | 5,448 | 256,688 | Miniature maintained SPDT, 16° lever inclination, center common and two outer throws. Envelope includes washer and solder eyes. Terminal numbering and bushing size depend on the supplier. |
| potentiometer | 16 × 24 × 23 | 3 | 7,571 | 313,328 | Generic B10K linear single-gang pot, split knurled shaft, radial solder eyes, center wiper. With the eyes facing the viewer and shaft up, terminals read 1–2–3 from left to right. Resistance taper, end-terminal numbering and mechanics are variant assumptions. |
| joystick | 26 × 20.62 × 37.5 | 5 | 16,706 | 791,884 | Generic dual-axis breakout with side-entry 2.54 mm header. Viewed from above with pins facing the viewer, left to right: GND, +5V, VRx, VRy, SW. VRx and VRy are passive wipers. Assumes a normally open switch that closes to ground. Hole spacing, outline and header order vary. |
| rotary-encoder | 12.63 × 29 × 14.44 | 5 | 7,146 | 415,020 | Vertical EC11-style quadrature encoder with milled D shaft. Three-terminal edge reads A–C–B from the shaft side with that edge facing the viewer. SW1 and SW2 are a separate normally open contact pair. Mechanical retention forks are excluded from the electrical pin list. |
| keypad-4x4 | 68 × 3.988 × 122 | 8 | 15,806 | 986,404 | Passive membrane matrix with an eight-way female connector. With legends upright and the tail toward the viewer, contacts run R1–R4 then C1–C4, left to right. R1 is the top row and C1 the left column. Tail length, connector style and matrix order vary among keypads. |

All five new catalog entries are unverified generic variants. Use a supplier drawing and continuity measurements before using any of these footprints for manufacture.

## Rebuild and verify

Run from this batch directory. Supply any subset of component IDs to rebuild just those parts. The existing push-button catalog is an input.

```sh
blender -b -t 4 --python-exit-code 1 -P scripts/build.py -- push-button toggle-switch potentiometer joystick rotary-encoder keypad-4x4
```

Each build exports a standalone glTF 2.0 binary, clears the scene, imports the file and checks all six bounds against the catalog within 0.025 mm. Every catalog pin must lie within 0.015 mm of the surface of its corresponding named metal contact. The script measures triangles on the imported meshes and enforces the 30,000-triangle and 1,500,000-byte limits. The 1200 × 1000 studio preview uses the reimported geometry. All colors and legends are material or mesh data in the GLB.
