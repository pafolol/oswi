import { AlertTriangle, Check, Copy, Globe, Loader2, Trash2, Upload, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { categories, inventory, publicGraph, licences, publish, publishedInfo, unpublish, useCommunity, type PublishedInfo } from "../lib/community";
import { studio } from "../lib/photo";
import { useStore } from "../lib/store";
import { captureThumbnail } from "../lib/thumbnail";
import { Button } from "./ui";

const AUTHOR_KEY = "oswi.community.author";

type Thumb = { status: "loading" } | { status: "ready"; base64: string; url: string } | { status: "error"; message: string };

const field = "h-9 w-full rounded-xl bg-active px-3 text-[13.5px]";

/** Confirmation dialog for publishing the open project. Nothing leaves the machine until the last button is pressed. */
export function CommunityPublish() {
  const open = useCommunity((s) => s.publishOpen);
  const snapshot = useStore((s) => s.snapshot);
  const dialog = useRef<HTMLDialogElement>(null);
  const ids = { title: useId(), desc: useId(), author: useId(), licence: useId() };
  const [thumb, setThumb] = useState<Thumb>({ status: "loading" });
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [cats, setCats] = useState<string[]>([]);
  const [author, setAuthor] = useState(() => localStorage.getItem(AUTHOR_KEY) ?? "");
  const [licence, setLicence] = useState<string>("CC-BY-4.0");
  const [withPrompt, setWithPrompt] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState<null | "publishing" | "removing">(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<PublishedInfo | null>(null);
  const [existing, setExisting] = useState<PublishedInfo | null>(null);
  const [copied, setCopied] = useState(false);

  const projectId = snapshot?.project.id;
  const suggested = snapshot?.categories ?? [];

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  useEffect(() => {
    if (!open || !projectId || !snapshot) return;
    let cancelled = false;
    setError(null);
    setDone(null);
    setConfirmed(false);
    setCopied(false);
    setTitle(snapshot.project.name);
    setDescription("");
    setWithPrompt(false);
    setCats(suggested.map(String).filter((c) => categories.some((k) => k.id === c)).slice(0, 3));
    void publishedInfo(projectId).then((p) => !cancelled && setExisting(p)).catch(() => !cancelled && setExisting(null));
    setThumb({ status: "loading" });
    void (async () => {
      // The thumbnail is drawn from the 3D view, which only exists while the Product tab is open.
      if (useStore.getState().view !== "product") useStore.getState().setView("product");
      for (let i = 0; i < 20 && !studio.current; i++) await new Promise((r) => setTimeout(r, 150));
      try {
        const shot = await captureThumbnail();
        if (!cancelled) setThumb({ status: "ready", ...shot });
      } catch (e) {
        if (!cancelled) setThumb({ status: "error", message: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, projectId]);

  if (!snapshot) return null;
  const close = () => useCommunity.getState().setPublishOpen(false);
  const inv = inventory(snapshot.graph, withPrompt, snapshot.project.prompt);
  const toggle = (id: string) => setCats((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length < 3 ? [...c, id] : c));
  const ready = thumb.status === "ready" && confirmed && title.trim() && author.trim() && cats.length > 0 && !busy && !existing;

  const send = async () => {
    if (thumb.status !== "ready" || !ready) return;
    setBusy("publishing");
    setError(null);
    try {
      localStorage.setItem(AUTHOR_KEY, author.trim());
      const design = { format: "oswi.design" as const, version: 1, name: title.trim(), prompt: inv.prompt, graph: publicGraph(snapshot.graph) };
      const { id, url } = await publish({ projectId: snapshot.project.id, design, meta: { title, description, categories: cats, author, licence }, thumbnail: thumb.base64 });
      setDone({ shareId: id, url, publishedAt: new Date().toISOString() });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy("removing");
    setError(null);
    try {
      await unpublish(snapshot.project.id);
      setExisting(null);
      setDone(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const published = done ?? existing;
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the link is visible in the dialog */
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="publish-title"
      onClose={close}
      onClick={(e) => e.target === dialog.current && close()}
      className="m-auto max-h-[90vh] w-[min(94vw,560px)] overflow-y-auto rounded-3xl bg-raised p-5 text-ink shadow-float backdrop:bg-black/40"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="publish-title" className="flex items-center gap-2 font-display text-[17px] font-semibold">
          <Globe size={18} aria-hidden="true" />Publicar en la comunidad
        </h2>
        <Button onClick={close} aria-label="Cerrar" title="Cerrar">
          <X size={16} />
        </Button>
      </div>

      {published ? (
        <div className="mt-4">
          <p className="flex items-center gap-2 font-medium">
            <Check size={16} className="text-ok" /> {done ? "Publicado" : "Este proyecto ya está publicado"}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <input readOnly value={published.url} onFocus={(e) => e.currentTarget.select()} className={`${field} selectable flex-1`} aria-label="Link de la publicación" />
            <Button variant="secondary" onClick={() => void copy(published.url)}>
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copiado" : "Copiar"}
            </Button>
          </div>
          <p className="mt-3 text-[12px] text-muted">
            La clave para retirarla se guardó solo en esta app, en la carpeta de datos (la llave de macOS se usará más adelante). Si borras esos datos ya no podrás retirarla desde aquí. Para publicarla de nuevo con cambios, primero retírala.
          </p>
          <Button variant="secondary" className="mt-3 !text-danger" disabled={busy !== null} onClick={() => void remove()}>
            {busy === "removing" ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" /> : <Trash2 size={14} />} Retirar de la comunidad
          </Button>
        </div>
      ) : (
        <>
          <p className="mt-2 text-[13px] text-muted">Revisa lo que se va a subir. No se publica nada hasta que lo confirmes abajo, y ningún agente puede publicar por ti.</p>

          <section className="mt-4 rounded-2xl bg-active p-3.5 text-[13px]" aria-label="Qué se va a subir">
            <p className="font-medium">Se subirá exactamente esto</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              <li>
                {inv.parts.length} pieza{inv.parts.length === 1 ? "" : "s"}: <span className="selectable text-muted">{inv.parts.slice(0, 12).join(", ")}{inv.parts.length > 12 ? "…" : ""}</span>
              </li>
              <li>{inv.wires} cables, {inv.joints} uniones, {inv.requirements} requisitos y las suposiciones del diseño</li>
              <li>{inv.parameters.length ? `Parámetros: ${inv.parameters.join("; ")}` : "Sin parámetros con nombre"}</li>
              <li>
                {inv.firmware.length ? (
                  <>
                    Código de firmware, que quedará <b>público y legible</b>: <span className="selectable font-mono text-[12px] text-muted">{inv.firmware.map((f) => f.path).join(", ")}</span>
                  </>
                ) : (
                  "Sin archivos de firmware"
                )}
              </li>
              <li>La miniatura que ves abajo y los datos que escribas aquí (título, descripción, categorías, autor y licencia)</li>
            </ul>
            <p className="mt-2 text-muted">No se sube: conversaciones, mensajes de los agentes, claves ni variables de entorno, rutas de tu equipo, archivos generados ni nada fuera del diseño.</p>
            {inv.paths.length > 0 && (
              <p role="alert" className="mt-2 flex gap-2 text-warn">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span>
                  Estos archivos mencionan rutas de tu equipo: <span className="font-mono">{inv.paths.join(", ")}</span>. Se publicarían tal cual.
                </span>
              </p>
            )}
            {inv.secrets.length > 0 && (
              <p role="alert" className="mt-2 flex gap-2 text-warn">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span>
                  Estos archivos parecen contener una contraseña, un nombre de WiFi o una clave: <span className="font-mono">{inv.secrets.join(", ")}</span>. Quítala antes de publicar; después no se puede editar.
                </span>
              </p>
            )}
          </section>

          <div className="mt-4 grid gap-3 sm:grid-cols-[180px_1fr]">
            <div className="grid aspect-[4/3] place-items-center overflow-hidden rounded-2xl bg-stage" aria-busy={thumb.status === "loading"}>
              {thumb.status === "ready" && <img src={thumb.url} alt="Miniatura que se publicará" className="size-full object-cover" />}
              {thumb.status === "loading" && <Loader2 size={20} className="animate-spin text-muted motion-reduce:animate-none" />}
              {thumb.status === "error" && <span className="px-3 text-center text-[12px] text-danger">{thumb.message}</span>}
            </div>
            <div className="space-y-2">
              <label htmlFor={ids.title} className="block text-[12px] font-medium text-muted">
                Título
              </label>
              <input id={ids.title} className={field} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
              <label htmlFor={ids.author} className="block text-[12px] font-medium text-muted">
                Nombre que se mostrará como autor
              </label>
              <input id={ids.author} className={field} maxLength={40} value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Tu nombre o apodo" />
            </div>
          </div>

          <label htmlFor={ids.desc} className="mt-3 block text-[12px] font-medium text-muted">
            Descripción corta
          </label>
          <textarea id={ids.desc} rows={3} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full resize-none rounded-xl bg-active p-3 text-[13.5px]" />

          <p className="mt-3 text-[12px] font-medium text-muted">Categorías (hasta 3)</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {categories.map((c) => (
              <button key={c.id} type="button" aria-pressed={cats.includes(c.id)} onClick={() => toggle(c.id)} className={`h-7 rounded-full px-3 text-[12px] font-medium transition ${cats.includes(c.id) ? "bg-accent text-accent-ink" : "bg-active text-muted hover:text-ink"}`}>
                {c.label}
              </button>
            ))}
          </div>

          <label htmlFor={ids.licence} className="mt-3 block text-[12px] font-medium text-muted">
            Licencia
          </label>
          <select id={ids.licence} className={field} value={licence} onChange={(e) => setLicence(e.target.value)}>
            {licences.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[12px] text-muted">{licences.find((l) => l.id === licence)?.note} Cualquiera podrá hacer un fork para modificarlo.</p>

          <label className="mt-3 flex items-start gap-2 text-[13px]">
            <input type="checkbox" checked={withPrompt} onChange={(e) => setWithPrompt(e.target.checked)} className="mt-0.5" />
            <span>
              Incluir el texto con el que pediste este producto <span className="text-muted">(por defecto no se sube)</span>
              {withPrompt && <span className="selectable mt-1 block rounded-lg bg-active p-2 text-[12px] text-muted">{snapshot.project.prompt.slice(0, 400)}</span>}
            </span>
          </label>

          <label className="mt-3 flex items-start gap-2 text-[13px] font-medium">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5" />
            <span>Entiendo que esto será público y que no se puede editar; solo retirar.</span>
          </label>

          {error && (
            <p role="alert" className="selectable mt-3 text-danger">
              {error}
            </p>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={close}>
              <X size={14} aria-hidden="true" /> Cancelar
            </Button>
            <Button variant="primary" disabled={!ready} onClick={() => void send()}>
              {busy === "publishing" ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" /> : <Upload size={14} />} Publicar ahora
            </Button>
          </div>
        </>
      )}
      {published && error && (
        <p role="alert" className="selectable mt-3 text-danger">
          {error}
        </p>
      )}
    </dialog>
  );
}
