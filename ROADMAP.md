# Roadmap

| Milestone | State |
|---|---|
| 1. Foundation: monorepo, Tauri, design system, PostgreSQL, projects | Done |
| 2. Real agents: Codex, Claude Code, streaming, delegation, Team view | Done except API providers |
| 3. Engineering state: Product Graph, events, revisions, validated patches, MCP server | Done except fine-grained invalidation |
| 4. Physical products: catalog, 3D assembly, Blender, parametric CAD | Parametric CAD and woodworking done; Blender renders not started |
| 5. Electronics and firmware | Wiring, circuit view and checks done; compilation done |
| 6. Simulation | Not started |
| 7. Product delivery: procurement, BOM, renders, manual, exports | Cut list, shopping list, build guide, STEP/STL/DXF/SVG/CSV done; renders and PDF not started |
| 8. Sharing | Not started |
| 9. Polish | Ongoing |

## Next, in order

1. A 3D printed product with real agents (the adjustable phone stand), then the ESP32 plant waterer with a printed enclosure.
2. Product renders with a headless Blender worker, using the same textures.
3. User tool and workshop profile.
4. Flash a connected board, with explicit permission, and show its serial output.
5. Verify the catalog against datasheets and mark entries accordingly.
6. First simulation backend: AVR8js with an Arduino Uno target.
7. Sharing, after agreeing a format with the iOS AR viewer.
