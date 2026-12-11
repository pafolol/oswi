# Mechanical models

Built with Blender 5.2.2. Each preview shows the re-imported GLB. Bounds are app X × Y × Z in mm. All six components have zero electrical pins.

Rebuild with `blender -b --python-exit-code 1 -P assets/models/mechanical/scripts/build.py`. Append `-- <id>` for one part.

| ID | Triangles | GLB bytes | Re-import bounds (mm) | Notes |
|---|---:|---:|---|---|
| wheel-65mm | 26,280 | 852,908 | 65.01 × 65.01 × 27.00 | Generic six-spoke TT wheel. Socket flats and tread are illustrative. |
| caster-ball | 12,268 | 324,344 | 32.00 × 22.00 × 32.00 | Generic four-hole transfer unit. Square flange follows the 32 × 32 mm envelope rather than the narrower catalog fallback. |
| servo-bracket | 16,248 | 618,116 | 34.00 × 28.00 × 22.03 | Illustrative 2 mm aluminum yoke. Servo and horn hole compatibility unverified. |
| motor-bracket | 3,992 | 154,220 | 24.00 × 25.00 × 30.00 | Generic 1.6 mm formed steel mount. Check shaft clearance and bolt spacing against the intended motor. |
| gears | 24,832 | 1,020,096 | 50.38 × 7.00 × 33.99 | Generic molded acetal pair. 0.5 mm extra center clearance for display. Dimensions describe the arranged pair. |
| screws-standoffs | 12,656 | 343,608 | 15.54 × 15.00 × 13.08 | Two loose pairs. External thread profile and internal thread entry simplified. Arrangement sets the catalog envelope. |
