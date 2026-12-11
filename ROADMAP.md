# Roadmap

OSWI is a platform for turning any physical product idea into something buildable. Electronics is one category among several. Audit of 2026-12-11: `docs/AUDIT-2026-12-11.md`.

| Milestone | State |
|---|---|
| 1. Foundation: monorepo, Tauri, design system, PostgreSQL, projects | Done |
| 2. Real agents: Codex, Claude Code, streaming, delegation, Team view | Done except API providers |
| 3. Engineering state: Product Graph, events, revisions, validated patches, MCP server | Done except fine-grained invalidation |
| 4. Parametric CAD and manufacturing outputs | Boxes, cylinders, extrusions, holes, STL, STEP, SVG nesting working; more operations, DXF outlines, 3MF in progress |
| 5. Universal product model: category, dynamic roles, adaptive workspace | In progress |
| 6. Catalog beyond electronics: materials, bearings, hinges, gears, fasteners | In progress |
| 7. Manufacturing planning per process (print, laser, CNC, sew, sheet metal) | Print checks and process model next |
| 8. Mechanical simulation: joints, motion, collision | Tipping and mass done; joints and true collision not started |
| 9. Animated assembly instructions | Static steps done; per-step explode and insertion animation not started |
| 10. Electronics and firmware | Wiring, circuit view, compile done; flash and serial untested on hardware; core install and one-time flash token missing |
| 11. Sharing, AR, renders | Share works with weak authorization; iOS AR not ship-ready; one still render |
| 12. Polish | Ongoing |

## Order of work

1. Product category and data-driven roles and tabs, so a table, a printed part, a mechanism, a sewn bag and a robot each get the right team and workspace.
2. CAD operations (chamfer, revolve, countersink, patterns, any-edge fillet), outline DXF for any flat part, 3MF.
3. Catalog: more materials and mechanical parts, each with a source for every engineering number and an explicit verified/unverified mark.
4. Five-category end-to-end test with real agents; record what works, what is partial, what is unsupported.
5. Print preparation checks (orientation, overhang, wall, tolerance) and a process model.
6. Joint kinematics and swept-volume collision; animated assembly guide.
7. Flash safety (one-time token, core install with approval, board match), monitor streaming.
8. Share lifecycle (delete, expiry, per-share secret), USDZ export, turntable and presentation outputs.
9. Remaining electronics pinout verification (Teensy back pads, Mega extras, sensors), only after the above.
10. Rebuild the native app, only after the owner authorizes it.
