# OSWI

Describe en una frase algo que quieras construir. Un equipo de diez agentes de IA lo diseña — circuito, firmware, carcasa o mueble, lista de compras —, revisa su propio trabajo y te enseña a armarlo paso a paso.

- **App de escritorio** (macOS, Tauri + React): `apps/desktop`. Instalación y ejecución: [docs/SETUP.md](docs/SETUP.md).
- **App de iPhone** (escanea el QR de un proyecto, míralo en AR, lupa mágica): `apps/ios`.
- **Servicio para compartir y galería de la comunidad**: `apps/share`.
- **Panel de Deska** (OSWI dentro de Deska, con acciones que otros agentes pueden llamar): `apps/deska-panel`.
- **Video del pitch**: [apps/pitch/out/oswi-pitch.mp4](apps/pitch/out/oswi-pitch.mp4).

Cómo funciona: [ARCHITECTURE.md](ARCHITECTURE.md). Qué está construido: [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

## OSWI dentro de Deska

OSWI funciona como panel de la comunidad en [Deska](https://deska.dev). Los agentes que trabajan en Deska se vuelven el equipo de diseño: buscan en el catálogo de piezas de OSWI, agregan y conectan piezas, escriben el firmware, agregan los pasos de armado y corren las revisiones de diseño de OSWI, mientras el panel muestra el diseño en vivo en tu canvas.

Para instalarlo:

1. Clona este repositorio.
2. En Deska abre **Marketplace → Yours → My panels → Create a panel → Load a folder** y elige `apps/deska-panel`.
3. Permite su acceso de agente (MCP) cuando Deska lo pida.
4. Pídele a cualquier agente en Deska:

   > Llama a panels_connected y usa el panel OSWI para diseñar una estación meteorológica de escritorio por menos de 30 USD: busca en el catálogo, agrega las piezas, conéctalas, escribe el firmware, agrega los pasos de armado y corre su revisión de diseño hasta que salga limpia.

El panel no necesita servidor ni red: el catálogo y las fotos vienen en la carpeta. Acciones, límites y cómo enviarlo al Marketplace: [apps/deska-panel/README.md](apps/deska-panel/README.md).
