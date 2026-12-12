# OSWI

Describe something you want to build in one sentence. A team of ten AI agents designs it — circuit, firmware, enclosure or furniture, shopping list — checks its own work, and teaches you to assemble it step by step.

- **Desktop app** (macOS, Tauri + React): `apps/desktop`. Setup and run: [docs/SETUP.md](docs/SETUP.md).
- **iPhone app** (scan a project's QR, see it in AR, magic loupe): `apps/ios`.
- **Share service and community gallery**: `apps/share`.
- **Deska panel** (OSWI inside Deska, with actions other agents can call): `apps/deska-panel`.
- **Pitch video**: [apps/pitch/out/oswi-pitch.mp4](apps/pitch/out/oswi-pitch.mp4).

How it works: [ARCHITECTURE.md](ARCHITECTURE.md). What is built: [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

## OSWI inside Deska

OSWI runs as a community panel in [Deska](https://deska.dev). The agents working in Deska become the design team: they search OSWI's parts catalog, add and wire parts, write the firmware, add the build steps and run OSWI's design checks, while the panel shows the design live on your canvas.

Install it:

1. Clone this repository.
2. In Deska open **Marketplace → Yours → My panels → Create a panel → Load a folder** and pick `apps/deska-panel`.
3. Allow its agent access (MCP) when Deska asks.
4. Ask any agent in Deska:

   > Call panels_connected and use the OSWI panel to design a desk weather station under 30 USD: search the catalog, add the parts, wire them, write the firmware, add the build steps and run its design check until it is clean.

The panel needs no server and no network: the catalog and photos ship in the folder. Actions, limits and how to submit it to the Marketplace: [apps/deska-panel/README.md](apps/deska-panel/README.md).
