import * as THREE from "three";

export type Finish = "bark" | "fabric" | "webbing" | "rope" | "metal" | "plastic" | "clear" | "wood" | "ground";

export const looks: Record<Finish, { tile: number; roughness: number; metalness: number; relief: number }> = {
  bark: { tile: 520, roughness: 0.96, metalness: 0, relief: 1.6 },
  fabric: { tile: 190, roughness: 0.9, metalness: 0, relief: 0.7 },
  webbing: { tile: 40, roughness: 0.78, metalness: 0, relief: 0.8 },
  rope: { tile: 36, roughness: 0.86, metalness: 0, relief: 1.2 },
  metal: { tile: 220, roughness: 0.34, metalness: 0.92, relief: 0.12 },
  plastic: { tile: 60, roughness: 0.44, metalness: 0, relief: 0.1 },
  clear: { tile: 200, roughness: 0.05, metalness: 0, relief: 0 },
  wood: { tile: 300, roughness: 0.7, metalness: 0, relief: 0.5 },
  ground: { tile: 700, roughness: 0.95, metalness: 0, relief: 0.35 },
};

const NAMES: [RegExp, Finish][] = [
  [/mosquet|tornillo|tuerca|argolla|gancho|acero|alumini|metal|hierro|ojo giratorio|carabiner|bolt|screw|steel|hook/, "metal"],
  [/correa|cinta|cincha|strap|webbing|velcro/, "webbing"],
  [/cable|wire/, "plastic"],
  [/cuerda|cord[oó]n|soga|mecate|bungee|rope|twine/, "rope"],
  [/^(el |tu |mi )?([aá]rbol|tronco|tree|trunk)/, "bark"],
  [/hamaca|hammock|tela|lona|coj[ií]n|funda|colch|mochila|bolsa|cortina|canvas|fabric|cushion/, "fabric"],
  [/madera|tabla|\bmesas?\b|puerta|\bsilla|estante|repisa|poste|escritorio|\bcama\b|wood|plank|table\b|door|shelf|chair|desk|\bpost\b/, "wood"],
  [/\bpared|\bmuro|\btecho|concreto|cemento|\bpiso\b|\bsuelo\b|piedra|\bviga|wall|ceiling|concrete|stone/, "ground"],
  [/acr[ií]lico|vidrio|cristal|glass|acrylic/, "clear"],
];

export function finishOfName(name: string, shape: string): Finish {
  if (shape === "sling") return "fabric";
  const lower = name.toLowerCase();
  return NAMES.find(([pattern]) => pattern.test(lower))?.[1] ?? "plastic";
}

export function finishOfMaterial(id: string): Finish | null {
  if (/steel|aluminium/.test(id)) return "metal";
  if (/canvas|ripstop/.test(id)) return "fabric";
  if (/webbing/.test(id)) return "webbing";
  if (/rope/.test(id)) return "rope";
  if (/acrylic/.test(id)) return "clear";
  return null;
}

/** The look of a made part: its material's own finish, or, when the user chose a colour for a printed or wooden
 * material that only has a catalog texture, a plain finish that shows that colour instead of the texture. */
export function finishOfSolid(material: string, chosenColor?: string): Finish | null {
  return finishOfMaterial(material) ?? (chosenColor ? (/^filament|acrylic/.test(material) ? "plastic" : "wood") : null);
}

function hash(x: number, y: number) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Value noise that repeats every `px` by `py` cells, so the texture tiles. */
function noise(u: number, v: number, px: number, py: number) {
  const x = u * px;
  const y = v * py;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const fx = ease(x - ix);
  const fy = ease(y - iy);
  const at = (i: number, j: number) => hash(((i % px) + px) % px, ((j % py) + py) % py);
  const top = at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx;
  const bottom = at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx;
  return top * (1 - fy) + bottom * fy;
}

const fbm = (u: number, v: number, px: number, py: number) =>
  noise(u, v, px, py) * 0.55 + noise(u, v, px * 2, py * 2) * 0.3 + noise(u, v, px * 4, py * 4) * 0.15;

/** Returns [height, brightness] for one texel. */
function texel(finish: Finish, u: number, v: number): [number, number] {
  const grit = noise(u, v, 128, 128);
  if (finish === "bark") {
    const warp = fbm(u, v, 5, 6) * 0.16;
    const ridge = 1 - Math.abs(fbm(u + warp, v, 14, 3) * 2 - 1);
    const crack = Math.abs(noise(u + warp, v, 5, 22) * 2 - 1);
    const h = ridge ** 3 * 0.75 + Math.min(1, crack * 3) * 0.15 + grit * 0.1;
    return [h, 0.42 + h * 0.62 + (fbm(u, v, 3, 3) - 0.5) * 0.3];
  }
  if (finish === "fabric" || finish === "webbing") {
    const count = finish === "fabric" ? 32 : 14;
    const x = u * count;
    const y = v * count;
    const over = (Math.floor(x) + Math.floor(y)) % 2 === 0;
    const h = Math.sin(Math.PI * (over ? x % 1 : y % 1)) * 0.8 + grit * 0.2;
    return [h, 0.8 + h * 0.17 + (noise(u, v, 40, 4) - 0.5) * 0.1];
  }
  if (finish === "rope") {
    const strand = Math.sin(Math.PI * ((u * 3 + v * 3) % 1));
    const fibre = noise(u + v, u - v, 90, 14);
    return [strand * 0.85 + fibre * 0.15, 0.62 + strand * 0.3 + fibre * 0.12];
  }
  if (finish === "metal") {
    const brush = noise(u, v, 3, 190);
    return [brush, 0.9 + brush * 0.08 + (fbm(u, v, 4, 4) - 0.5) * 0.08];
  }
  if (finish === "wood") {
    const ring = Math.abs(((fbm(u, v, 2, 7) * 9) % 1) * 2 - 1);
    return [ring * 0.5 + grit * 0.2, 0.78 + ring * 0.2 + grit * 0.04];
  }
  if (finish === "ground") {
    const patch = fbm(u, v, 6, 6);
    return [patch * 0.6 + grit * 0.4, 0.9 + (patch - 0.5) * 0.12 + (grit - 0.5) * 0.07];
  }
  return [grit, 0.97 + grit * 0.03];
}

const cache = new Map<Finish, { map: THREE.Texture; normal: THREE.Texture }>();

export function finishMaps(finish: Finish) {
  const known = cache.get(finish);
  if (known) return known;
  const n = 512;
  const heights = new Float32Array(n * n);
  const canvases = [0, 1].map(() => Object.assign(document.createElement("canvas"), { width: n, height: n }));
  const [color, normal] = canvases.map((c) => c.getContext("2d")!.createImageData(n, n));
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const [h, bright] = texel(finish, x / n, y / n);
      heights[y * n + x] = h;
      const value = Math.max(0, Math.min(255, bright * 255));
      color.data.set([value, value, value, 255], (y * n + x) * 4);
    }
  }
  const at = (x: number, y: number) => heights[((y + n) % n) * n + ((x + n) % n)];
  const strength = looks[finish].relief * 3;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = new THREE.Vector3((at(x - 1, y) - at(x + 1, y)) * strength, (at(x, y + 1) - at(x, y - 1)) * strength, 1).normalize();
      normal.data.set([(d.x + 1) * 127.5, (d.y + 1) * 127.5, (d.z + 1) * 127.5, 255], (y * n + x) * 4);
    }
  }
  const [map, bump] = [color, normal].map((data, i) => {
    canvases[i].getContext("2d")!.putImageData(data, 0, 0);
    const texture = new THREE.CanvasTexture(canvases[i]);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = i === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.anisotropy = 8;
    return texture;
  });
  const made = { map, normal: bump };
  cache.set(finish, made);
  return made;
}
