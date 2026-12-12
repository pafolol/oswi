# Diseño: tokens en uso

Fuente: `apps/desktop/src/styles.css` (variables CSS, tema claro por defecto, oscuro con `data-theme="dark"`).

## Color
- Superficies: `--canvas`, `--chrome` (fondo de ventana), `--raised` (tarjetas), `--stage` (escenario 3D), `.board` (tablero punteado).
- Texto: `--ink`, `--muted`, `--faint` (solo decoración o texto grande: no cumple contraste en cuerpo pequeño).
- Acento: `--accent` (índigo) y `--accent-soft`. Estados: `--ok`, `--warn`, `--danger`.
- Roles de los agentes: `--role-*` (pasteles). Úsalos para anillos, puntos y rellenos; el texto va en `--ink` o `--muted`, nunca en el color del rol.

## Formas y sombra
- Tarjeta: `rounded-3xl bg-raised shadow-float`. Elemento dentro de una tarjeta: `rounded-2xl`. Controles: `rounded-full`.
- Una sola sombra: `shadow-float` (`--shadow`). Las líneas finas usan `border-line`.

## Tipografía
- Cuerpo: sistema (`font-sans`), 13.5px. Títulos: `font-display` (SF Rounded).
- Escala: 12px (apoyo), 13.5px (cuerpo), 15px (título de tarjeta), 17px (sección), 28px (cifra o título de vista), 40px (portada).
- Evitar 11.5, 12.5 y 13 sueltos: usar 12 o 13.5.

## Espaciado
- Padding de vista 20px (`p-5`), de barra 12px (`p-3`), huecos de rejilla 16px (`gap-4`) o 12px (`gap-3`).

## Movimiento
- Pulsar: `active:scale-[0.97]` en `Button`. Entradas: resorte de `motion` (0.45s).
- Animaciones que no provoca la persona (mascotas, puntos de estado, spinners): CSS global detiene las de `@media (prefers-reduced-motion)`; las de `motion` usan `useReducedMotion`; las de SVG consultan `matchMedia`.
- Regla de honestidad: toda animación del equipo se deriva de eventos reales de los agentes, nunca de temporizadores.

## Foco y estados
- Foco visible global: `:focus-visible` anillo de 2px en `--accent`. `data-bare` solo si el contenedor muestra `focus-within`.
- Hover: `hover:brightness-95` / `hover:bg-active`. Pulsado: `active:scale`.

## Componentes compartidos
- `components/ui.tsx`: `Button`, `Segmented`, `StatusDot`, `Empty` (pantalla completa), `RoleMark`.
- `components/kit.tsx`: `Card`, `SectionHeader`, `StatTile`, `EmptyState`, `Skeleton`, `InlineBanner`, `plainError`.

## Texto
- Español claro, oraciones en minúscula inicial de frase, sin jerga. Un error dice qué falló y qué hacer.
