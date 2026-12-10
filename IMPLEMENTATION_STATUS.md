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
| Workspace, Mission Control, 3D, schematic, firmware views | Visual review in a browser against the live backend |
| Native macOS app | A full project run from inside OSWI.app: create, approve, live conversation, 3D updates, code editor under the production security policy |
| Quit during a run | No app, agent or PostgreSQL processes left behind |

In the native app, Mission Control, the schematic and the history view have not been visually checked; they were reviewed in the browser.

macOS pauses rendering while the window is fully hidden, so the conversation and 3D view repaint when it is brought forward again.

## Implemented but not exercised

- Provider permission requests (approve or deny in the conversation). Agents have no tools that trigger them in normal runs.
- Automatic retry of a failed task.
- Codex session resume for follow-up requests.
- Moving a part by editing its position in the inspector.
- Command palette.

## Not built

- Firmware compilation (Arduino CLI, PlatformIO) and serial console
- Emulation, simulation (Rapier, ngspice), virtual instruments, Failure Lab
- Blender worker and parametric CAD
- Procurement and sourced prices. Any cost an agent mentions is its own unsourced estimate.
- Bill of materials, Product Studio, Build Manual, exports, `.oswi` packages
- Cloud sharing service and web viewer
- API providers (OpenAI, Anthropic, OpenRouter, compatible endpoints, Ollama) and Keychain storage
- Per-role provider and model settings (the choice is per project)
- Professional mode
- Research, Simulation, Procurement, Manufacturing, Product Design and Documentation roles
- Reference images and file attachments
- Dependency-based invalidation
- Database backup, restore and major-version upgrades
- Bundled PostgreSQL binaries
- Component import and editing

## Known limitations

- All 17 catalog components are unverified. Dimensions and pinouts have not been checked against datasheets.
- 3D geometry is built from boxes and cylinders. It is not manufacturing geometry.
- Electrical checks do not cover current limits, pull-ups or reset wiring. Passing them does not mean a circuit is safe.
- Firmware has never been compiled.
- Concurrent edits are serialised, so none are lost, but two agents moving the same part resolve as last write wins.
- PostgreSQL must be installed on the machine (`brew install postgresql@16`).
- Codex runs with a read-only sandbox and with shell, browser, computer-use, plugins, hooks and your other MCP servers disabled. This depends on Codex feature flag names and should be rechecked after Codex upgrades.
- The orchestrator's scheduling loop has no automated tests.
