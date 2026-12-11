import type { Component, Pin } from "./types";

export interface PinView {
  turn?: "cw" | "ccw" | null;
  w: number;
  h: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

const images = import.meta.glob<string>("../../../../assets/pinviews/*.webp", { query: "?url", import: "default", eager: true });
const infos = import.meta.glob<PinView>("../../../../assets/pinviews/*.json", { import: "default", eager: true });

const views = new Map<string, { url: string; view: PinView }>(
  Object.entries(infos).flatMap(([path, view]) => {
    const url = images[path.replace(/json$/, "webp")];
    return url ? [[path.split("/").pop()!.replace(/\.json$/, ""), { url, view }] as const] : [];
  }),
);

export const pinview = (id: string) => views.get(id);

export const LABEL_COLUMN = 92;
export const CHIP_WIDTH = 62;
export const CHIP_HEIGHT = 22;
const CHIP_GAP = 6;
const PAD_Y = 14;

export interface Spot {
  pin: Pin;
  side: 0 | 1;
  dot: { x: number; y: number };
  chipY: number;
}

export interface PhotoLayout {
  url: string;
  width: number;
  height: number;
  image: { x: number; y: number; w: number; h: number };
  spots: Spot[];
  order: [Pin[], Pin[]];
}

/** Real size on screen: a long board is big, a resistor small, but never unreadable. */
const longSide = (component: Component) => Math.min(300, Math.max(180, Math.max(component.dimensions_mm[0], component.dimensions_mm[2]) * 5.2));

/** Where each wired pin sits on the module's picture, and a label for it in the column on its side. */
export function layoutPhoto(component: Component, sides: [Pin[], Pin[]]): PhotoLayout | null {
  const found = pinview(component.id);
  if (!found) return null;
  const { view, url } = found;
  const aspect = view.w / view.h;
  const long = longSide(component);
  const w = aspect >= 1 ? long : long * aspect;
  const h = aspect >= 1 ? long / aspect : long;
  const dotAt = (pin: Pin) => {
    const u = (pin.position[0] - view.x0) / (view.x1 - view.x0);
    const v = (pin.position[2] - view.z0) / (view.z1 - view.z0);
    const [fx, fy] = view.turn === "cw" ? [1 - v, u] : view.turn === "ccw" ? [v, 1 - u] : [u, v];
    return { x: fx * w, y: fy * h };
  };

  const columns = sides.map((list, side) => {
    const spots = list.map((pin) => ({ pin, side: side as 0 | 1, dot: dotAt(pin), chipY: 0 }));
    const rowHeight = 1.5;
    spots.sort((a, b) => {
      if (Math.abs(a.dot.y - b.dot.y) > rowHeight * 2) return a.dot.y - b.dot.y;
      // Pins in one row: the ones nearest the label column go first on the near half so leaders don't cross.
      const upper = a.dot.y < h / 2;
      return (a.dot.x - b.dot.x) * (side === 1 === upper ? -1 : 1);
    });
    return spots;
  });

  const step = CHIP_HEIGHT + CHIP_GAP;
  for (const spots of columns) {
    spots.forEach((s, i) => {
      s.chipY = Math.max(PAD_Y + s.dot.y - CHIP_HEIGHT / 2, i ? spots[i - 1].chipY + step : PAD_Y);
    });
  }
  const bottom = Math.max(h + PAD_Y * 2, ...columns.map((spots) => (spots.length ? spots[spots.length - 1].chipY + CHIP_HEIGHT + PAD_Y : 0)));
  const width = LABEL_COLUMN * 2 + w;
  return {
    url,
    width,
    height: bottom,
    image: { x: LABEL_COLUMN, y: PAD_Y, w, h },
    spots: columns.flat().map((s) => ({ ...s, dot: { x: LABEL_COLUMN + s.dot.x, y: PAD_Y + s.dot.y } })),
    order: [columns[0].map((s) => s.pin), columns[1].map((s) => s.pin)],
  };
}
