import type { Category, Graph, Material } from "./types";

/// Which parts of the workspace a product needs, from what it is (the engine's categories) and what it is made of.
export interface Workspace {
  /// Circuit and Code: only products with electronics.
  electronics: boolean;
  /// Cut list: something is cut from sheet or board stock (wood, metal, fabric, acrylic).
  stock: boolean;
  /// Any part is cut from fabric, so a flat pattern exists.
  textile: boolean;
  /// Everything cut is fabric: the cut list is replaced by the pattern.
  textileOnly: boolean;
  /// Print list ("Piezas"): something is 3D printed.
  printed: boolean;
  /// Any part with real geometry: the files can be generated.
  made: boolean;
  /// There is something to weigh, balance, power or watch move.
  simulatable: boolean;
  /// Label of the tab that lists what to cut or print, if any.
  piecesLabel: string | null;
}

export function workspaceFor(graph: Graph | undefined, categories: Category[] | undefined, materials: Record<string, Material>): Workspace {
  const has = (c: Category) => categories?.includes(c) ?? false;
  const solids = graph?.parts.filter((p) => p.solid) ?? [];
  const forms = solids.map((p) => materials[p.solid!.material]?.form);
  const stock = forms.some((f) => f === "sheet" || f === "board");
  const printed = forms.some((f) => f === "filament");
  const electronics = has("electronics");
  const made = solids.length > 0;
  const textileOnly = stock && has("textile") && !has("furniture") && !has("metalwork");
  const piecesLabel = stock && printed ? "Cortes y piezas" : stock ? (textileOnly ? "Corte de tela" : "Lista de cortes") : printed ? "Piezas" : null;
  return { electronics, stock, textile: solids.some((p) => materials[p.solid!.material]?.family === "textile"), textileOnly, printed, made, simulatable: made || electronics || (graph?.motions?.length ?? 0) > 0 || (graph?.links?.length ?? 0) > 0, piecesLabel };
}

export const categoryLabel: Record<Category, string> = {
  furniture: "mueble o carpintería",
  printed: "piezas impresas",
  mechanism: "mecanismo",
  electronics: "electrónica",
  textile: "textil",
  metalwork: "metal",
};
