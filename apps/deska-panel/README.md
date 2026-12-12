# OSWI panel for Deska

OSWI is an app where a team of AI agents (each one a blob mascot) designs hardware you can build. This panel brings that team into Deska: agents working in Deska call the panel's actions to search the parts catalog, add parts, wire pins, write firmware, add assembly steps and run checks, while the page shows the design updating live. You can also use it by hand: load the example, remove parts or wires, start over, and export the design.

The page is plain HTML, ES modules and CSS. There is no build step, no framework and no network access.

## Install in Deska

1. Open **Marketplace -> Yours -> My panels -> Create a panel -> Load a folder**.
2. Pick the `apps/deska-panel` folder.
3. When Deska asks, allow the panel's agent access (MCP).

## How agents use it

Once the panel is loaded and agent access is allowed, each action becomes a tool. The tool name depends on where the panel comes from: while it is loaded from a folder, Deska gives it a development id (`dev-<hash>`) and the tools are named `dev_<hash>__<action>`; once it is installed from the Marketplace they are named `oswi__<action>` (for example `oswi__add_part`). The reliable way is to ask the agent to call `panels_connected` and use what it lists. Agents that only have the generic tools can reach the same actions through `panel_action`.

Example prompt to give an agent:

> Call panels_connected to find the OSWI panel, then use it to design a desk weather station under 30 USD: search the catalog, add the parts, wire them, write the firmware, add the build steps and run the design check until it is clean.

People and agents go through the same code (`applyAction` in `design.js`), so a click on "remove" behaves exactly like an agent calling `remove_part`.

### Actions

| Action | Kind | What it does |
|---|---|---|
| `search_catalog` | read | Searches the parts catalog by text and optional category; returns up to 12 parts with price range and pin names. |
| `get_component` | read | Returns one catalog part with all its pins (kind, voltage, max voltage, required). |
| `get_design` | read | Summarises the current design: parts, wires, firmware files, build steps, cost and budget. |
| `check_design` | read | Runs the electrical checks and returns findings with a suggestion for each. |
| `get_firmware` | read | Returns the content of one firmware file. |
| `new_design` | write | Starts a new design (name, prompt, budget, requirements), replacing the current one. |
| `add_part` | write | Adds a catalog part under a short id of your choosing. |
| `add_custom_part` | write | Adds a made-to-measure box or cylinder (size in mm, color). |
| `remove_part` | write | Removes a part, its wires, and its mentions in the build steps. |
| `connect` | write | Wires one pin to another pin. |
| `disconnect` | write | Removes the wire between two pins. |
| `write_firmware` | write | Creates or overwrites a firmware file, or appends to it. |
| `add_step` | write | Adds an assembly step with the parts it uses. |

The exact input and output schemas are in `panel.json`.

## Submit it to the Marketplace

1. Add 1 to 5 images of the panel under `screenshots/`.
2. In Deska, press **Submit...** on the loaded folder.

Deska reviews every version you submit.

## Development

- `node apps/deska-panel/tools/build-catalog.mjs` regenerates `catalog.json`, `parts/` and `pets/` from the repo catalog.
- `node --test apps/deska-panel/design.test.mjs` runs the tests for `design.js`.
- Open `index.html?mock` from any static server to try the panel outside Deska, for example:

  ```sh
  python3 -m http.server 8123 --directory apps/deska-panel
  # then open http://127.0.0.1:8123/index.html?mock
  ```

  Mock mode installs a small in-memory `window.deska`. In the browser console, `__oswiAgent(action, input)` fires an agent call and resolves with the answer the panel gave, for example `__oswiAgent('add_part', { id: 'dht', name: 'Sensor DHT22', catalog_id: 'dht22' })`. Add `&dark` to the URL (or call `__oswiTheme('dark')`) to try dark mode.

Files:

| File | Role |
|---|---|
| `panel.json` | Deska manifest: permissions and the action schemas. |
| `index.html`, `app.js`, `app.css` | The page. `app.js` renders each tab from the state and answers agent calls one at a time. |
| `design.js` | Pure design logic (actions, checks, cost, example). Shared with the tests. |
| `catalog.json`, `parts/`, `pets/` | Parts catalog, part photos and the agent mascots, shipped inside the folder. |

## Limits

- **No network, by design.** A panel with agent access may not go online, so the catalog and the photos ship inside the folder. Refresh them with `build-catalog.mjs`.
- **No 3D view.** The full OSWI desktop app has it.
- **Export format.** "Exportar" saves a `.oswi.json` file, which is OSWI's shared design format.
- State is kept with `deska.storage` (no `localStorage`), shared between the visible panel and the hidden copy Deska uses to serve agent calls.
