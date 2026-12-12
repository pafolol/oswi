import { ChevronLeft, ChevronRight, Flag, GitFork, Globe, Loader2, RefreshCw, Search, SearchX, WifiOff, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { EmptyState } from "../components/kit";
import { Button } from "../components/ui";
import { categories, categoryLabel, fork, licenceLabel, licences, listCommunity, report, reportReasons, thumbnailUrl, useCommunity, viewerUrl, type CommunityItem } from "../lib/community";
import { useStore } from "../lib/store";
import type { ProviderKind } from "../lib/types";

function Thumb({ id, className = "" }: { id: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setUrl(null);
    setFailed(false);
    thumbnailUrl(id).then((u) => live && setUrl(u), () => live && setFailed(true));
    return () => void (live = false);
  }, [id]);
  return (
    <div className={`grid aspect-[4/3] place-items-center overflow-hidden bg-stage ${className}`}>
      {url ? <img src={url} alt="" className="size-full object-cover" /> : failed ? <Globe size={20} className="text-faint" /> : <Loader2 size={18} className="animate-spin text-faint motion-reduce:animate-none" />}
    </div>
  );
}

function Chips({ ids }: { ids: string[] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {ids.map((c) => (
        <span key={c} className="rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-medium text-accent">
          {categoryLabel(c)}
        </span>
      ))}
    </div>
  );
}

function Detail({ item, onClose }: { item: CommunityItem; onClose: () => void }) {
  const theme = useStore((s) => s.theme);
  const providers = useStore((s) => s.system?.providers ?? []);
  const [provider, setProvider] = useState<ProviderKind>(() => (providers.find((p) => p.installed && p.authenticated)?.harness ?? "claude_code"));
  const [step, setStep] = useState<"idle" | "confirm" | "working" | "report" | "reported">("idle");
  const [view3d, setView3d] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState<string>("other");
  const [note, setNote] = useState("");
  const licence = licences.find((l) => l.id === item.licence);

  useEffect(() => {
    setStep("idle");
    setView3d(false);
    setError(null);
    setNote("");
  }, [item.id]);

  const doFork = async () => {
    setStep("working");
    setError(null);
    try {
      await fork(item, provider);
      useCommunity.getState().setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStep("confirm");
    }
  };

  const doReport = async () => {
    setStep("working");
    setError(null);
    try {
      await report(item.id, reason, note);
      setStep("reported");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStep("report");
    }
  };

  return (
    <aside aria-label={`Detalle de ${item.title}`} className="flex h-full w-[380px] shrink-0 flex-col overflow-y-auto border-l border-line p-5">
      <div className="flex items-start justify-between gap-2">
        <h2 className="selectable font-display text-[18px] leading-tight font-semibold">{item.title}</h2>
        <Button onClick={onClose} aria-label="Cerrar detalle" title="Cerrar">
          <X size={15} />
        </Button>
      </div>
      <p className="mt-0.5 text-[13px] text-muted">por {item.author}</p>

      {view3d ? (
        <iframe title={`Vista 3D de ${item.title}`} src={viewerUrl(item.id, theme)} sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer" className="mt-4 aspect-[4/3] w-full rounded-2xl bg-stage" />
      ) : (
        <Thumb id={item.id} className="mt-4 rounded-2xl" />
      )}
      <Button variant="secondary" className="mt-2 self-start" onClick={() => setView3d(!view3d)}>
        {view3d ? "Ver miniatura" : "Ver en 3D"}
      </Button>
      {view3d && <p className="mt-1 text-[12px] text-muted">Vista de solo lectura: no crea ningún proyecto en tu equipo.</p>}

      <div className="mt-3">
        <Chips ids={item.categories} />
      </div>
      {item.description && <p className="selectable mt-3 text-[13.5px] whitespace-pre-wrap">{item.description}</p>}
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
        <dt className="text-muted">Licencia</dt>
        <dd>{licenceLabel(item.licence)}</dd>
        <dt className="text-muted">Piezas</dt>
        <dd>{item.parts}</dd>
        <dt className="text-muted">Forks</dt>
        <dd>{item.forks}</dd>
        <dt className="text-muted">Publicado</dt>
        <dd>{item.created ? new Date(item.created).toLocaleDateString("es") : "—"}</dd>
      </dl>
      <p className="mt-2 text-[12px] text-muted">{licence?.note}</p>

      {step === "idle" && (
        <Button variant="primary" className="mt-5 !h-10" onClick={() => setStep("confirm")}>
          <GitFork size={14} aria-hidden="true" /> Hacer fork
        </Button>
      )}
      {(step === "confirm" || step === "working") && (
        <div className="mt-5 rounded-2xl bg-active p-3.5 text-[13px]">
          <p className="font-medium">Crear tu copia</p>
          <p className="mt-1 text-muted">
            Se descarga el diseño, se valida igual que un link compartido y se crea un proyecto nuevo y aparte en tu equipo. No se ejecuta nada de la publicación: el firmware solo se carga a una placa si tú lo confirmas después. Tu proyecto mostrará “Fork de {item.title}” con su autor y licencia.
            {item.licence === "CC-BY-SA-4.0" && " Si compartes tu versión, debe llevar la misma licencia."}
            {item.licence === "CC-BY-NC-4.0" && " Solo puedes usarlo sin fines comerciales."}
          </p>
          {providers.length > 1 && (
            <label className="mt-2 flex items-center gap-2">
              <span className="text-muted">Agentes</span>
              <select value={provider} onChange={(e) => setProvider(e.target.value as ProviderKind)} className="h-8 rounded-full bg-raised px-3">
                {providers.map((p) => (
                  <option key={p.harness} value={p.harness} disabled={!p.installed}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="mt-3 flex gap-2">
            <Button variant="primary" disabled={step === "working"} onClick={() => void doFork()}>
              {step === "working" && <Loader2 size={14} className="animate-spin motion-reduce:animate-none" />} Crear mi copia
            </Button>
            <Button variant="secondary" disabled={step === "working"} onClick={() => setStep("idle")}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
      {(step === "report" || step === "reported") && (
        <div className="mt-5 rounded-2xl bg-active p-3.5 text-[13px]">
          {step === "reported" ? (
            <p>Gracias. Guardamos tu aviso para revisarlo.</p>
          ) : (
            <>
              <p className="font-medium">Denunciar esta publicación</p>
              <select aria-label="Motivo" value={reason} onChange={(e) => setReason(e.target.value)} className="mt-2 h-8 w-full rounded-full bg-raised px-3">
                {reportReasons.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
              <textarea aria-label="Detalle (opcional)" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Detalle (opcional)" className="mt-2 w-full resize-none rounded-xl bg-raised p-2" />
              <div className="mt-2 flex gap-2">
                <Button variant="primary" onClick={() => void doReport()}>
                  Enviar
                </Button>
                <Button variant="secondary" onClick={() => setStep("idle")}>
                  Cancelar
                </Button>
              </div>
            </>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="selectable mt-3 text-danger">
          {error}
        </p>
      )}
      {step === "idle" && (
        <Button className="mt-3 self-start" onClick={() => setStep("report")}>
          <Flag size={13} /> Denunciar
        </Button>
      )}
    </aside>
  );
}

/** The community gallery, as a layer under the top bar so project tabs keep working. */
export function Community() {
  const open = useCommunity((s) => s.open);
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: CommunityItem[]; pages: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<CommunityItem | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(query.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await listCommunity(page, category, q));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [page, category, q]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  // Opening a project or one of its tabs leaves the gallery.
  const activeId = useStore((s) => s.activeId);
  const view = useStore((s) => s.view);
  useEffect(() => useCommunity.getState().setOpen(false), [activeId, view]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("dialog[open]") && useCommunity.getState().setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-x-0 top-14 bottom-0 z-30 pr-3 pb-3 pl-3">
      <section aria-label="Comunidad" className="flex h-full overflow-hidden rounded-3xl bg-canvas shadow-float">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-3 p-5 pb-3">
            <div>
              <h1 className="flex items-center gap-2 font-display text-[20px] font-semibold"><Globe size={18} aria-hidden="true" />Comunidad</h1>
              <p className="text-[13px] text-muted">Productos que otras personas publicaron. Haz un fork para modificarlos con tus propios agentes.</p>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <div className="relative">
                <Search size={14} className="pointer-events-none absolute top-2.5 left-3 text-muted" />
                <input aria-label="Buscar en la comunidad" value={query} maxLength={60} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar" className="h-9 w-56 rounded-full bg-active pr-3 pl-8 text-[13.5px]" />
              </div>
              <Button onClick={() => useCommunity.getState().setOpen(false)} aria-label="Cerrar la comunidad" title="Cerrar">
                <X size={16} />
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 px-5 pb-3" role="group" aria-label="Categorías">
            {[{ id: "", label: "Todas" }, ...categories].map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={category === c.id}
                onClick={() => {
                  setCategory(c.id);
                  setPage(1);
                }}
                className={`h-7 rounded-full px-3 text-[12px] font-medium transition ${category === c.id ? "bg-accent text-accent-ink" : "bg-active text-muted hover:text-ink"}`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5" aria-busy={loading}>
            {error ? (
              <div role="alert" className="grid h-full place-items-center text-center">
                <div>
                  <WifiOff size={26} className="mx-auto mb-2 text-faint" aria-hidden="true" />
                  <p className="selectable text-danger">{error}</p>
                  <Button variant="secondary" className="mt-3" onClick={() => void load()}>
                    <RefreshCw size={14} aria-hidden="true" /> Reintentar
                  </Button>
                </div>
              </div>
            ) : !data ? (
              <div className="h-full [&>div]:h-full"><EmptyState icon={Loader2} title="Cargando la comunidad" /></div>
            ) : data.items.length === 0 ? (
              <div className="h-full [&>div]:h-full"><EmptyState icon={q || category ? SearchX : Globe} title={q || category ? "Nada con ese filtro" : "Todavía no hay publicaciones"}>{q || category ? "Prueba con otra búsqueda o categoría." : "Publica el primero desde un proyecto, con el botón de subir de la barra superior."}</EmptyState></div>
            ) : (
              <>
                <ul className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))" }}>
                  {data.items.map((item) => (
                    <li key={item.id}>
                      <button type="button" onClick={() => setSelected(item)} aria-pressed={selected?.id === item.id} className={`block w-full overflow-hidden rounded-2xl bg-raised text-left shadow-float transition hover:-translate-y-0.5 ${selected?.id === item.id ? "ring-2 ring-accent" : ""}`}>
                        <Thumb id={item.id} />
                        <div className="space-y-1.5 p-3">
                          <p className="truncate font-display text-[14.5px] font-semibold">{item.title}</p>
                          <Chips ids={item.categories} />
                          <p className="flex items-center justify-between text-[12px] text-muted">
                            <span className="truncate">{item.author}</span>
                            <span className="flex shrink-0 items-center gap-1" title="Forks">
                              <GitFork size={12} /> {item.forks}
                            </span>
                          </p>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
                {data.pages > 1 && (
                  <div className="mt-5 flex items-center justify-center gap-3 text-[13px]">
                    <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                      <ChevronLeft size={14} aria-hidden="true" /> Anterior
                    </Button>
                    <span className="text-muted">
                      Página {page} de {data.pages}
                    </span>
                    <Button variant="secondary" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>
                      Siguiente <ChevronRight size={14} aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
        {selected && <Detail item={selected} onClose={() => setSelected(null)} />}
      </section>
    </div>
  );
}
