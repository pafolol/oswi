# Implementation status

Last updated: 2026-12-10

## Working and verified

| Capability | How it was verified |
|---|---|
| Managed PostgreSQL (own cluster, socket only) | Integration test; first launch of OSWI.app; clean stop on quit |
| Event log, ordered live updates, revisions, concurrent patches | Integration test with 12 concurrent writers |
| Claude Code provider | Full rover project run: 5 tasks, 26 parts, 32 wires, 3 firmware files |
| Codex provider | Plant monitor project: planning, approval, execution, automatic correction task |
| Parallel tasks with dependencies | Observed in both runs |
| Collaborative mode (approve the plan) | Approved from the UI |
| Follow-up requests | Resumed the Chief Engineer session; only incremental tasks were created |
| Stop | Running agent process terminated, none left behind |
| Electrical rule checks | Unit tests |
| Firmware compilation with Arduino CLI (Arduino Uno and ESP32) | Compiled agent-written programs for both boards; a live run where the Firmware Engineer wrote and compiled its program |
| Compiler sandbox | Manual test: a program including a file from the home folder gets "Operation not permitted" |
| Product, Circuit and Team tabs, activity panel, live animations driven by agent events | Visual review in a browser during real agent runs |
| Native macOS app | A full project run from inside OSWI.app: create, approve, live conversation, 3D updates, code editor under the production security policy |
| Quit during a run | No app, agent or PostgreSQL processes left behind |
| A product with no electronics | Real Claude Code run of the 140 cm desk prompt: architect, woodworking and quality agents only; 15 parts; no design errors |
| Parametric dimensions | Desk at spec dimensions, then only the width changed from 1400 to 1600 mm: five pieces grew by 200 mm, one board added, 7 build steps rewritten, CAD rebuilt with no overlaps |
| Build guide with hardware positions | Desk: every screw and dowel is computed from the part geometry, listed with measurements and drawn in 3D. The order is planned by taking the product apart, and a test replays it on the real desk. Drill bit sizes are sourced (`assets/catalog/materials.json`). Nobody has built the desk from it |
| Electronics and a printed case together, with real agents | ESP32 plant waterer: wiring, firmware that compiles, a hollow PETG case with lid and cradles. Not flashed to a board or tested with water. The reviewer agent still lists the USB opening and header pin clearance as open |
| Changing a finished design | Asked for a better power supply on the waterer: four new tasks, 4×AA replaced by two 18650 holders, case resized, pump power capped in firmware, no check findings afterwards |
| A 3D printed product with real agents | Adjustable phone stand: 11 PLA parts, all solids valid, STL files laid flat for printing. Not printed physically |
| CAD files (CadQuery, sandboxed, no network) | STEP re-imported with the right number of solids; all valid; unit test checks a drilled panel's volume |
| Cut list, sheet layout, build guide, material shopping list | Unit tests and visual review |
| PDF build booklet | Desk (49 pages), plant waterer and phone stand generated and inspected page by page. Hidden-line drawings, drilling views with dimensions, hardware at 1:1, wiring table. Never printed on paper, so the 1:1 page is unmeasured |
| User tool profile | Unit tests; a real run of a side table with only a drill and a saw: the agents used screws only, no dowels or large holes. Their written notes gave their own screw positions and said no countersink bit was needed, contradicting the build guide; the instructions were tightened afterwards and that has not been re-run. The profile only warns on older designs, it does not redesign them |
| Photorealistic screws and dowels | Four Blender models checked for exact size and orientation. The wood screws were seen in the app driving into countersunk holes; the dowel and confirmat models have not been looked at closely in the app |
| Old electronics projects still open | Rover project reviewed after the change; unit test loads a graph saved in the old format |

The parts library and history still use their earlier layouts.

macOS pauses rendering while the window is fully hidden, so the conversation and 3D view repaint when it is brought forward again.

## Implemented but not exercised

- Provider permission requests (approve or deny in the conversation). Agents have no tools that trigger them in normal runs.
- Automatic retry of a failed task.
- Codex session resume for follow-up requests.
- Moving a part by editing its position in the part card.
- Command palette.

## Not built

- PlatformIO, flashing a physical board and the serial console
- Emulation, rigid-body physics (Rapier), circuit simulation (ngspice), virtual instruments, Failure Lab. Kinematics and mesh collision exist, see Simulation.
- Blender worker and product renders
- Product Studio, PDF manual, GLB and USDZ export, `.oswi` packages
- User tool and workshop profile
- Saving physical build progress, or reporting a problem from a build step
- API providers (OpenAI, Anthropic, OpenRouter, compatible endpoints, Ollama) and Keychain storage
- Per-role provider and model settings (the choice is per project)
- Professional mode
- Research, Software, Simulation, Procurement, Manufacturing, CAD, Product Design and Documentation roles
- Reference images and file attachments
- Fine-grained invalidation: generated files are marked out of date as a whole
- Database backup, restore and major-version upgrades
- Bundled PostgreSQL binaries
- Component import and editing

## Known limitations

- All 17 catalog components are unverified. Dimensions and pinouts have not been checked against datasheets.
- Boards, sensors, motors and drivers have detailed models (`assets/models/`); the other components are still boxes and cylinders. None of it is manufacturing geometry. The model shows the catalog's 15 pins per side, while the real DevKitC V4 has 19.
- Electrical checks do not cover current limits, pull-ups or reset wiring. Passing them does not mean a circuit is safe.
- A program that compiles has not been run, in simulation or on hardware.
- The compiler runs under `sandbox-exec` with network access blocked and the home folder unreadable except the Arduino folders. `sandbox-exec` is deprecated by Apple.
- Agents can only use the libraries already installed (see `docs/SETUP.md`).
- Concurrent edits are serialised, so none are lost, but two agents moving the same part resolve as last write wins.
- PostgreSQL must be installed on the machine (`brew install postgresql@16`).
- Codex runs with a read-only sandbox and with shell, browser, computer-use, plugins, hooks and your other MCP servers disabled. This depends on Codex feature flag names and should be rechecked after Codex upgrades.
- The orchestrator's scheduling loop has no automated tests.

## Made parts (furniture and 3D printed)

- Parts are boxes, cylinders, extruded profiles, shells, slings, revolved (turned) profiles, sweeps (a rect, ellipse or circle section along a 3-32 point path, polyline or spline) or lofts (2-8 rect or ellipse sections, smooth). Sweep and loft volume comes from the CAD; the weight estimate uses documented approximations (area x path length; prismatoid between sections). A smooth loft through 3 or more different sections can bulge about 2% past the largest section; holes, fillets and chamfers are not meaningful on sweeps and lofts yet (a fillet that does not fit falls back to a sharp edge with a warning); a sweep's envelope size for stability and overlap checks is conservative. Features: holes (through, blind, countersunk, counterbored), linear and polar hole patterns (up to 200 holes from 40 definitions), fillets and chamfers on selectable edges (all, top, bottom, vertical, front, back). Dimensions can be expressions of named parameters. Not yet: slots, pockets, threads, mirror patterns, patterns of features other than holes.
- Exports per part: STL and, for printed (filament) parts, 3MF (CadQuery, millimetres). A DXF outline is written for sheet boxes and for flat profiled extrusions (thickness at most half the shorter side): the real outline as lines and arcs, with through holes along the thickness as circles. Countersinks appear as the plain bore; blind and side holes are left out. G-code and USDZ are not produced.
- The 3D view still draws revolved, swept and lofted parts as boxes; every made part now also gets a `<part>.glb` (manifest kind `glb`, millimetres, y up, in the part's own frame without position or rotation, with the part colour and material name) for the viewer to use. The CAD files and the weight estimate use the real shape.
- Textile flat patterns (parts of a textile material): per-part DXF (`pattern_dxf`, cutting line + sewing line) and, per fabric, a nested DXF and SVG on the fabric width (`pattern_nest_dxf`, `pattern_nest_svg`), with a seam allowance of 10 mm unless the parameter `seam_allowance` is set. Exact for flat rectangles, profiled extrusions and slings (as an unrolled arc). A swept strap unfolds as a strip (path length x profile perimeter, as a sewn tube), approximate on tight curves. A lofted body is only approximated by a band plus a base; double-curved surfaces cannot be flattened exactly and the report says so. Nesting is a simple shelf packing; no grain direction, darts, pleats or pattern matching. Not yet in the 2D view of the desktop app.
- The CAD engine needs a one-time setup: `tools/cad/setup.sh` (about 1.3 GB).
- Strength, sag and tipping are not calculated. The app says so on every furniture project.
- Sheet layout tries a few orderings and keeps the one with the fewest sheets. It is not guaranteed to be optimal.
- Screw and dowel positions are described in words, not dimensioned.
- Textures are generated by `tools/textures/make.py`. No third-party texture library is used.
- Material prices (`assets/catalog/material-prices.json`) are US estimates looked up on 2026-12-10; several come from search results only.
- Quick overlap checks only cover plain boxes; round or shaped parts are checked when the CAD files are built.
- The budget is recorded for new projects and compared with the price range in the Shop.

## Simple mode, build guide and shop

- Simple mode (the default) shows Product, Build guide and Shop. Advanced adds Circuit, Team and Code.
- The build guide is generated from the product graph, with no model involved. It cannot flash a board.
- Shop prices are per-unit ranges in `assets/catalog/prices.json`, looked up on 2026-12-10 and not live. Three sensors are estimates only. Store buttons without a price open that store's search.
- The Money Advisor is a read-only agent. It cannot change the design or buy anything.
- The Arduino Uno pin positions in the catalog do not match a real Uno's layout. Pin names are right.

## Simulation (kinematics and collision)

What is computed, from the product graph, with no hand-made animation:
- Typed links (`links` in the graph, patches `SetLink` and `RemoveLink`, tools `set_link`, `remove_link`, `check_motion` for the Mechanical and Mechanism roles): fixed, revolute (pivot, axis, min/max degrees), prismatic (axis, min/max mm), gear (turns opposite to its driver by a ratio), belt (same direction), crank (arm, rod and slider with radius, rod length and offset). Links can be parented to each other. Graphs saved before links existed load with none. The drawn pose is value 0 of every link; a crank must be drawn pointing along its slide direction.
- `oswi-fabrication/src/kinematics.rs` solves the poses exactly (rigid transforms, the crank-slider in closed form). Tested: a crank-slider of radius r has stroke 2r (60 mm for r 30), the slider is at sqrt(L^2 - r^2) at 90 degrees, the rod keeps its length and stays attached to the crank pin and the slider for an offset slider, a rod shorter than the crank jams at asin(L/r) (found by bisection), a hinge stops at its limit, gear and belt ratios, chained links.
- Mesh collision (`collision.rs`, `tools/cad/collide.py`, same sandbox as the CAD worker): the CAD meshes are moved through the sampled poses, overlaps are measured with manifold3d, clearance is exact vertex-to-triangle and edge-to-edge distance on the facing triangles. Tested against real CAD output: a hinged door hits a wall between 25 and 30 degrees, a crank-slider locks against a stop between 50 and 60 degrees, a clear door reports 90 mm of clearance.
- Simulation tab: sliders, a play button that steps through poses the backend returned, a collision list, and "calculado" / "no calculado" labels. The 3D view applies the poses through a small wrapper (`Posed`).

Limits, stated in the tab:
- Only geometry. No forces, torque, friction, stress, deformation, load or timing. Gears and belts have no tooth or tension model.
- Collisions are sampled in steps (72 by default): a contact shorter than one step can be missed. Overlaps under 2 mm3 count as contact. Pairs that already overlap as drawn (a pin in its hole) are ignored unless the overlap grows. Parts without a CAD mesh (bought parts, components) are not checked and are listed.
- Clearance is measured only between parts closer than 100 mm. When a part has more than 1200 triangles facing the other, the distance is a sampled estimate and the tab shows its error.
- Collision needs the CAD files; the tab creates them if they are missing or out of date. Needs the CAD engine installed.
- The old `set_motion` preview is still illustrative and unrelated to links.
- Not exercised: a real agent run that defines links, the tab in the running desktop app (checked by type-check and Rust tests only).

## Written but not yet tested on hardware

Upload to a board over USB and a serial monitor. Port filtering, the refusal paths and error messages are tested; nothing has been flashed to a real board yet, and the serial monitor has never received data (Arduino's tool rejects a simulated port). Only the user can start an upload, after a confirmation; agents have no tool for it.

## Sharing and community

- Private share by link (`apps/share/api/share.php`): unlisted, random 8-character id, 1 MB cap, 30 uploads per IP per hour. Round trip tested in Rust.
- Community gallery (`apps/share/api/community.php`, desktop view `Comunidad`): publish with explicit metadata (title, description, 1-3 categories, author name, one of four modification-friendly CC licences, PNG thumbnail up to 300 KB), paged newest-first listing with category filter and text search, owner secret returned once (SHA-256 stored) for unpublishing, reports stored as files, per-IP rate limits, fork counter (one per IP per design per day). Fork = the existing validated import into a new local project, with provenance (original id, title, author, licence) kept in the app data directory and shown as "Fork de ...".
- Publishing always goes through a confirmation dialog that lists what is uploaded; there is no agent tool for it. The owner secret is stored in the app data directory (file mode 0600); Keychain storage is planned.
- Tested: Rust unit tests (metadata, thumbnail, id, provenance and secret storage, oversize design); the PHP library (58 checks) and the HTTP endpoint (publish, list, get, thumbnail, fork, report, forged secret, bad id, oversize, unpublish) under PHP 8.3 compiled to WebAssembly.
- Not tested: the desktop interface in a running app (gallery, publish dialog, thumbnail capture from a second WebGL renderer, the embedded 3D viewer iframe), a real Apache/Hostinger deployment, and the real viewer folder (`apps/share/viewer`, built separately).
- Not built: accounts, a moderation queue UI (reports are files read by hand), editing a publication (only unpublish and republish), thumbnail from a Blender render or the booklet picture (the thumbnail comes from the 3D view only), storing the secret in the Keychain, a database (the listing scans files; fine for a few thousand designs).
