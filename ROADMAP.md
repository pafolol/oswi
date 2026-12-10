# Roadmap

| Milestone | State |
|---|---|
| 1. Foundation: monorepo, Tauri, design system, PostgreSQL, projects | Done |
| 2. Real agents: Codex, Claude Code, streaming, delegation, Mission Control | Done except API providers |
| 3. Engineering state: Product Graph, events, revisions, validated patches, MCP server | Done except dependency invalidation |
| 4. Physical products: catalog, 3D assembly, Blender, parametric CAD | Catalog and viewport started |
| 5. Electronics and firmware | Wiring, schematic and checks done; compilation not started |
| 6. Simulation | Not started |
| 7. Product delivery: procurement, BOM, renders, manual, exports | Not started |
| 8. Sharing | Not started |
| 9. Polish | Ongoing |

## Next, in order

1. Compile firmware with Arduino CLI, feed diagnostics back to the firmware agent with bounded retries. Needs approval to download board packages.
2. Verify the catalog against datasheets and mark entries accordingly.
3. Blender worker that produces GLB assets for catalog components and product renders.
4. CadQuery chassis and enclosure generation with STEP and STL export.
5. First simulation backend: AVR8js with an Arduino Uno target.
6. Bill of materials with sourced supplier offers.
