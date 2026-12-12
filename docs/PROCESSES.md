# Manufacturing processes and print preparation

`Process` (crates/oswi-catalog) is data on a material: `processes` in `assets/catalog/materials.json`
(optional). When empty it is inferred: filament -> `fdm_print`, textile sheet/board -> `sew`,
wood sheet/board -> `wood`. Only acrylic is tagged `laser` so far.

| Process | Steps | Checks | State |
|---|---|---|---|
| fdm_print | print step (STL + 3MF in the chosen orientation) | overhang, orientation, first layer, thin wall, bridge span, bed size and split | Working, computed from the real mesh (tools/cad/printcheck.py) |
| laser | DXF outlines offered inside the saw cut step | `laser_not_flat` | Partial: no kerf, power or speed data; only flat parts with DXF |
| sew | hem step, pattern notes (existing) | existing | Partial |
| wood | existing woodworking steps | existing | Working |
| cnc, sheet_bend, weld, cast | none | none | Declared in the enum only. `Process::supported()` is false. No steps, no checks, no data |

## Printer profile (workshop.json `printer`)
Nozzle, layer height, filament, clearance, shrink, overhang angle, minimum wall, maximum bridge.
Every empty field resolves to a default listed in `PrintSettings.defaulted` and the findings say
"valor por defecto sin verificar". Primary sources could not be fetched (Prusa knowledge base URLs
returned 404 or no text), so the defaults (0.4 nozzle, 0.2 layer, 0.2 clearance, 0 shrink, 45 degrees
from vertical, 2 x nozzle wall, 10 mm bridge) are community rules of thumb, see `DEFAULTS_NOTE`.

## Fit
A hole in a printed part gets `clearance` added to its diameter (and to the countersink or
counterbore diameter) when its part is in a joint with hardware, or its purpose names an
eje/shaft/rodamiento/bearing/tornillo/screw/perno/bolt/pin/pasador. Precedence: profile value, then
product parameter `clearance_mm`, then parameter `clearance_<joint id>` (largest among the part's joints).
Limitation: a joint override applies to every receiving hole of both parts, because holes are not linked to joints.
Shrink scales the exported printable by 1 + shrink/100 (0 = nothing).

## Measurements (all estimates on the tessellated mesh)
- Wall: 2000 surface samples, ray along the inward normal, 3rd percentile of the hit distance. A very small fin can be missed.
- Overhang: facets tilted more than the threshold from vertical, excluding facets lying on the bed; under 1 mm2 is ignored as tessellation noise.
- Bridge: width (shorter side) of the largest flat downward face not on the bed. It does not know where supports are.
- Orientation: the best of the 6 axis-aligned ones that fit the bed, by lowest overhang, then largest bed contact.
- The profile is part of the CAD cache key, but not of the manifest fingerprint: changing it regenerates on the next file generation, not before.
