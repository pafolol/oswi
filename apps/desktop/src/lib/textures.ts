import table from "../../../../assets/textures/textures.json";

const files = import.meta.glob<string>("../../../../assets/textures/*/*.jpg", { query: "?url", import: "default", eager: true });

export type TextureSet = { color: string; rough: string; normal: string };

export const textureSet = (name: string): TextureSet => {
  const url = (map: string) => files[`../../../../assets/textures/${name}/${map}.jpg`];
  return { color: url("color"), rough: url("rough"), normal: url("normal") };
};

export const surfaces = table as Record<string, { face: string; edge: string; mm: number }>;

export const swatch = (material: string) => (surfaces[material] ? textureSet(surfaces[material].face).color : null);
