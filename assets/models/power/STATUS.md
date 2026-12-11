# Power models

Dimensions use millimetres. Each GLB is reimported before rendering. Checks cover the base-centred envelope, triangle and byte budgets, and each named electrical contact. Through-hole and snap anchors use the centre of the upper rim.

| Component | Triangles | GLB bytes | Variant and assumptions |
|---|---:|---:|---|
| battery-4aa | 22,684 | 799,580 | Four installed LR6 cells. The two side bushings terminate at the existing catalog anchors in place of free leads. |
| holder-18650 | 8,775 | 332,960 | Empty generic 1S tray for a flat-top cell, with end solder tabs and a conical spring. Tab spacing, retention lips and footprint are variant assumptions. |
| lipo-battery | 4,282 | 207,804 | Generic 3.7 V pouch, 49 × 30 mm seal outline with a folded insulated header. Overall length includes short stripped leads in the illustrated pose. Capacity unspecified. |
| battery-9v | 5,226 | 216,728 | Upright alkaline PP3 with 12.7 mm snap spacing. Small round positive stud and hexagonal negative socket. Terminal anchors are at their top opening centres. |
| dc-jack | 4,820 | 203,528 | Generic horizontal 5.5 × 2.1 mm jack. Three PCB tails represent centre, sleeve and normally closed sleeve switch. Tail pattern and switch assignment vary by supplier. |
| buck-5v | 14,190 | 627,512 | Representative fixed-output layout fitted to the existing 22 × 6 × 17 mm envelope and four original pad centres. Component markings and routing vary. |
| tp4056-charger | 23,286 | 1,025,928 | Protected USB-C variant. Six external solder pads including B− and protected OUT−. The USB tongue represents the connector visually. Pad spacing, component placement and board height are approximate. |
| boost-converter | 15,322 | 690,632 | MT3608-style adjustable board with top-adjust trimmer and 22 µH inductor. Output voltage is adjustable. Board envelope and pad spacing approximate. |
