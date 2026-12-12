import type { Graph, Project, SharedDesign, SharedStep } from "./types";

const FORMAT = "oswi.design";
const VERSION = 1;
const MAX_DOWNLOAD = 1_048_576;
export const shareUrl = ((import.meta.env.VITE_SHARE_URL as string | undefined) || "https://oswi.pafodev.com").replace(/\/+$/, "");
export const shareKey = import.meta.env.VITE_SHARE_KEY as string | undefined;

/** Uploads a snapshot of the design (and its assembly steps, if any) and returns the public link. Throws a message fit for the UI. */
export async function shareDesign(project: Pick<Project, "name" | "prompt">, graph: Graph, guide: SharedStep[] = []): Promise<string> {
  const design: SharedDesign = { format: FORMAT, version: VERSION, name: project.name, prompt: project.prompt, graph, ...(guide.length && { guide }) };
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (shareKey) headers["x-oswi-key"] = shareKey;
  const response = await fetch(`${shareUrl}/api/share.php`, { method: "POST", headers, body: JSON.stringify(design) }).catch(() => {
    throw new Error("No se pudo llegar al servidor de compartir. Revisa tu internet o inténtalo más tarde.");
  });
  if (response.status === 403) throw new Error("La clave de compartir no es válida.");
  if (response.status === 413) throw new Error("El diseño es demasiado grande para compartirlo.");
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).trim().slice(0, 200);
    throw new Error(detail || `No se pudo compartir (error ${response.status}).`);
  }
  const body = (await response.json().catch(() => null)) as { url?: unknown } | null;
  if (typeof body?.url !== "string") throw new Error("El servidor respondió algo inesperado al compartir.");
  return body.url;
}

/**
 * Accepts what a link can carry (same rules as `ProjectLoader.jsonURL` on iOS):
 * `oswi://open?url=<inner>`, `https://host/p/<id>` or `https://host/p/<id>.json`.
 * Returns the `.json` URL, or null when the input is not an http(s) design link.
 */
export function designJsonUrl(input: string): string | null {
  try {
    let url = new URL(input.trim());
    if (url.protocol === "oswi:") url = new URL(url.searchParams.get("url") ?? "");
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const path = url.pathname.replace(/\/+$/, "");
    if (!path) return null;
    url.pathname = path.endsWith(".json") ? path : `${path}.json`;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

/** Downloads and checks a shared design. Throws a message fit for the UI. */
export async function fetchDesign(input: string): Promise<SharedDesign> {
  const url = designJsonUrl(input);
  if (!url) throw new Error("Ese link no es de un diseño OSWI");
  const response = await fetch(url).catch(() => {
    throw new Error("No se pudo descargar el diseño. Revisa el link y tu conexión a internet.");
  });
  if (response.status === 404) throw new Error("No encontramos ese diseño. Puede que el link esté mal escrito.");
  if (!response.ok) throw new Error(`No se pudo descargar el diseño (error ${response.status}).`);
  // Downloaded designs are untrusted: refuse anything past the 1 MB the service itself allows before parsing it.
  const text = await response.text().catch(() => "");
  if (text.length > MAX_DOWNLOAD) throw new Error("Ese diseño es demasiado grande para abrirlo.");
  const design = (() => {
    try {
      return JSON.parse(text) as Partial<SharedDesign> | null;
    } catch {
      return null;
    }
  })();
  if (design?.format !== FORMAT || typeof design.version !== "number") throw new Error("Ese link no es de un diseño OSWI");
  if (design.version > VERSION) throw new Error("Este diseño es de una versión más nueva de OSWI. Actualiza la app para abrirlo.");
  if (typeof design.name !== "string" || !Array.isArray(design.graph?.parts)) throw new Error("El diseño está incompleto o dañado.");
  return design as SharedDesign;
}
