import { create } from "zustand";
import { rpc } from "./transport";
import { shareKey, shareUrl } from "./share";
import type { Graph, Project, ProviderKind, SharedDesign } from "./types";
import { fetchDesign } from "./share";
import { useStore } from "./store";

/** Slugs shared with the service (apps/share/api/lib.php) and crates/oswi-core/src/community.rs. */
export const categories = [
  { id: "electronics", label: "Electrónica" },
  { id: "furniture", label: "Muebles" },
  { id: "printed", label: "Impresión 3D" },
  { id: "mechanism", label: "Mecanismos" },
  { id: "textile", label: "Textil" },
  { id: "metalwork", label: "Metal" },
  { id: "other", label: "Otros" },
] as const;

export const licences = [
  { id: "CC0-1.0", label: "CC0 · dominio público", note: "Cualquiera puede usarlo y modificarlo sin condiciones." },
  { id: "CC-BY-4.0", label: "CC BY · con crédito", note: "Se puede usar y modificar, incluso para vender, dando crédito." },
  { id: "CC-BY-SA-4.0", label: "CC BY-SA · con crédito y misma licencia", note: "Con crédito; las versiones derivadas deben compartirse con esta misma licencia." },
  { id: "CC-BY-NC-4.0", label: "CC BY-NC · con crédito, sin uso comercial", note: "Con crédito y solo para uso no comercial." },
] as const;

export const reportReasons = [
  { id: "illegal", label: "Contenido ilegal" },
  { id: "dangerous", label: "Peligroso" },
  { id: "copyright", label: "Copia de otra obra" },
  { id: "personal-data", label: "Datos personales o claves" },
  { id: "spam", label: "Spam" },
  { id: "other", label: "Otro motivo" },
] as const;

export const categoryLabel = (id: string) => categories.find((c) => c.id === id)?.label ?? id;
export const licenceLabel = (id: string) => licences.find((l) => l.id === id)?.label ?? id;

export interface CommunityItem {
  id: string;
  title: string;
  description: string;
  categories: string[];
  author: string;
  licence: string;
  forks: number;
  parts: number;
  created: string;
}

export const validId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9]{8}$/.test(id);

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(Math.floor(v), 1e9) : 0);

/** The service is not trusted blindly: anything off-shape is dropped, text is clipped, URLs are never taken from it. */
export function parseItem(raw: unknown): CommunityItem | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== "object" || !validId(r.id)) return null;
  const title = text(r.title, 80).trim();
  if (!title) return null;
  const known = (id: string) => categories.some((c) => c.id === id);
  return {
    id: r.id,
    title,
    description: text(r.description, 500),
    categories: Array.isArray(r.categories) ? r.categories.filter((c): c is string => typeof c === "string" && known(c)).slice(0, 3) : [],
    author: text(r.author, 40).trim() || "Anónimo",
    licence: licences.some((l) => l.id === r.licence) ? (r.licence as string) : "CC-BY-NC-4.0",
    forks: count(r.forks),
    parts: count(r.parts),
    created: text(r.created, 30),
  };
}

const api = `${shareUrl}/api/community.php`;

async function request(action: string, init?: RequestInit, query = ""): Promise<Response> {
  const headers: Record<string, string> = { ...(init?.body ? { "content-type": "application/json" } : {}) };
  if (init?.method === "POST" && shareKey) headers["x-oswi-key"] = shareKey;
  const response = await fetch(`${api}?action=${action}${query}`, { ...init, headers }).catch(() => {
    throw new Error("No se pudo llegar a la comunidad. Revisa tu internet o inténtalo más tarde.");
  });
  if (response.status === 429) throw new Error("Demasiadas solicitudes seguidas. Espera un rato e inténtalo otra vez.");
  if (response.status === 403) throw new Error("El servidor rechazó la solicitud.");
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
    throw new Error(typeof body?.error === "string" ? `El servidor respondió: ${body.error.slice(0, 160)}` : `Error ${response.status} de la comunidad.`);
  }
  return response;
}

export async function listCommunity(page: number, category: string, q: string) {
  const query = `&page=${page}&per=12${category ? `&category=${encodeURIComponent(category)}` : ""}${q ? `&q=${encodeURIComponent(q.slice(0, 60))}` : ""}`;
  const body = (await (await request("list", undefined, query)).json().catch(() => null)) as { items?: unknown[]; page?: unknown; pages?: unknown; total?: unknown } | null;
  if (!body || !Array.isArray(body.items)) throw new Error("La comunidad respondió algo inesperado.");
  return {
    items: body.items.map(parseItem).filter((i): i is CommunityItem => i !== null),
    page: Math.max(1, count(body.page)),
    pages: Math.max(1, count(body.pages)),
    total: count(body.total),
  };
}

const thumbs = new Map<string, string>();
/** Thumbnails come through fetch so the app's image policy can stay closed to remote hosts. */
export async function thumbnailUrl(id: string): Promise<string> {
  if (!validId(id)) throw new Error("id");
  const cached = thumbs.get(id);
  if (cached) return cached;
  const response = await request("thumb", undefined, `&id=${id}`);
  const blob = await response.blob();
  if (blob.type !== "image/png" || blob.size > 307_200) throw new Error("miniatura inválida");
  const url = URL.createObjectURL(blob);
  thumbs.set(id, url);
  return url;
}

export const viewerUrl = (id: string, theme: string) => `${shareUrl}/viewer/?id=${id}&theme=${theme === "dark" ? "dark" : "light"}`;

export interface PublishInput {
  projectId: string;
  design: SharedDesign;
  meta: { title: string; description: string; categories: string[]; author: string; licence: string };
  thumbnail: string; // PNG, base64
}

/** Uploads a publication the user confirmed. The owner secret is stored locally right away; it is never shown again. */
export async function publish(input: PublishInput): Promise<{ id: string; url: string }> {
  const meta = await rpc<PublishInput["meta"]>("community.check", { meta: input.meta, thumbnail: input.thumbnail });
  const response = await request("publish", { method: "POST", body: JSON.stringify({ design: input.design, meta, thumbnail: input.thumbnail }) });
  const body = (await response.json().catch(() => null)) as { id?: unknown; url?: unknown; secret?: unknown } | null;
  if (!validId(body?.id) || typeof body?.secret !== "string" || typeof body.url !== "string") throw new Error("El servidor respondió algo inesperado al publicar.");
  try {
    await rpc("community.published.set", { id: input.projectId, shareId: body.id, secret: body.secret, url: body.url });
  } catch (e) {
    throw new Error(`Se publicó (${body.url}) pero no se pudo guardar la clave para retirarlo. Guárdala tú: ${body.secret}. ${e instanceof Error ? e.message : ""}`);
  }
  return { id: body.id, url: body.url };
}

export interface PublishedInfo {
  shareId: string;
  url: string;
  publishedAt: string;
}

export const publishedInfo = (projectId: string) => rpc<PublishedInfo | null>("community.published.get", { id: projectId });

export async function unpublish(projectId: string): Promise<void> {
  const own = await rpc<{ shareId: string; secret: string } | null>("community.published.secret", { id: projectId });
  if (!own) throw new Error("Este proyecto no está publicado desde este equipo.");
  try {
    await request("unpublish", { method: "POST", body: JSON.stringify({ id: own.shareId, secret: own.secret }) });
  } catch (e) {
    // Already gone on the server (or the secret no longer matches): nothing left we can do remotely; say so rather than loop.
    if (!(e instanceof Error && /rechaz/.test(e.message))) throw e;
    throw new Error("El servidor no reconoce la clave de esta publicación; puede que ya se haya retirado.");
  }
  await rpc("community.published.clear", { id: projectId });
}

export async function report(id: string, reason: string, note: string): Promise<void> {
  await request("report", { method: "POST", body: JSON.stringify({ id, reason, note: note.slice(0, 500) }) });
}

/**
 * Forks a publication: downloads it from the service's fixed path (never a URL the listing supplied), validates it
 * with the same import path as a shared link, creates a new local project and records where it came from.
 */
export async function fork(item: CommunityItem, provider: ProviderKind): Promise<Project> {
  const design = await fetchDesign(`${shareUrl}/p/${item.id}.json`);
  const project = await rpc<Project>("projects.import", { design, mode: "collaborative", provider, model: null });
  await rpc("community.provenance.set", { id: project.id, provenance: { forked_from: item.id, title: item.title, author: item.author, licence: item.licence } });
  void request("fork", { method: "POST", body: JSON.stringify({ id: item.id }) }).catch(() => {}); // the counter is best effort
  const store = useStore.getState();
  await store.refreshProjects();
  await store.open(project.id);
  return project;
}

export interface Provenance {
  forked_from: string;
  title: string;
  author: string;
  licence: string;
}
export const provenanceOf = (projectId: string) => rpc<Provenance | null>("community.provenance.get", { id: projectId });

/** The graph as it will be published: a part's model name is kept only if it is a plain file name, never a path. */
export function publicGraph(graph: Graph): Graph {
  return { ...graph, parts: graph.parts.map((p) => (p.model && !/^[A-Za-z0-9._-]{1,80}$/.test(p.model) ? { ...p, model: undefined } : p)) };
}

/** What a publication would contain, for the confirmation dialog. */
export function inventory(graph: Graph, includePrompt: boolean, prompt: string) {
  return {
    parts: graph.parts.map((p) => p.name),
    parameters: (graph.parameters ?? []).map((p) => `${p.label || p.name} = ${p.value}`),
    wires: graph.wires.length,
    joints: graph.joints?.length ?? 0,
    requirements: graph.requirements.length,
    firmware: graph.firmware.map((f) => ({ path: f.path, bytes: f.content.length })),
    prompt: includePrompt ? prompt : "",
    paths: graph.firmware.filter((f) => /\/Users\/|\/home\/|[A-Za-z]:\\Users\\/.test(f.content)).map((f) => f.path),
    secrets: graph.firmware.filter((f) => /(password|passwd|pwd|secret|api[_-]?key|token|ssid)\s*[=:\[]|\bconst\s+char\s*\*\s*\w*(ssid|pass)/i.test(f.content)).map((f) => f.path),
  };
}

interface CommunityState {
  open: boolean;
  publishOpen: boolean;
  setOpen: (open: boolean) => void;
  setPublishOpen: (open: boolean) => void;
}

export const useCommunity = create<CommunityState>((set) => ({
  open: false,
  publishOpen: false,
  setOpen: (open) => set({ open }),
  setPublishOpen: (publishOpen) => set({ publishOpen }),
}));
