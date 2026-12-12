import { Clapperboard, FileText, FolderOpen, Image as ImageIcon, LoaderCircle, Smartphone, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { rpc } from "../lib/transport";
import { Button } from "../components/ui";

type Output = { name: string; label: string; size: number; modified: number };
type Job = { id: string; kind: string; state: "running" | "done" | "failed" | "cancelled"; progress: number; message: string; error: string | null; notes: string[] };
type Status = {
  blender: boolean;
  cad: boolean;
  pieces: number;
  scene: { cad: number; models: number; stand_ins: number; cad_missing: number };
  outputs: Output[];
  job: Job | null;
  turntable: { seconds: number; fps: number };
};

const actions = [
  { kind: "hero", label: "Render principal", note: "Una imagen desde tres cuartos, sobre un piso de estudio.", icon: ImageIcon },
  { kind: "turntable", label: "Giro de 360°", note: "Video MP4 y una animación pequeña que se repite.", icon: Clapperboard },
  { kind: "sheet", label: "Hoja de presentación", note: "Una página en PDF con nombre, render, medidas y estado.", icon: FileText },
  { kind: "ar", label: "Modelo 3D y realidad aumentada", note: "GLB en metros y USDZ para Quick Look del iPhone.", icon: Smartphone },
] as const;

const size = (bytes: number) => (bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`);

function Preview({ project, file }: { project: string; file: Output }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    rpc<{ data: string; type: string }>("render.image", { id: project, name: file.name }).then(
      (r) => live && setSrc(`data:${r.type};base64,${r.data}`),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [project, file.name, file.modified]);
  return src ? <img src={src} alt={file.label} className="w-full rounded-xl ring-1 ring-line" /> : <div className="h-32 animate-pulse rounded-xl bg-active" />;
}

export function Presentation({ project, onClose }: { project: string; onClose: () => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      setStatus(await rpc<Status>("render.status", { id: project }));
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    }
  }, [project]);

  useEffect(() => {
    void load();
  }, [load]);

  const running = status?.job?.state === "running";
  useEffect(() => {
    if (!running) return;
    timer.current = window.setInterval(() => void load(), 1500);
    return () => window.clearInterval(timer.current);
  }, [running, load]);

  const start = async (kind: string) => {
    setError(null);
    try {
      await rpc("render.start", { id: project, kind });
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    }
    await load();
  };
  const cancel = async () => {
    if (status?.job) await rpc("render.cancel", { job: status.job.id }).catch(() => {});
    await load();
  };

  const images = status?.outputs.filter((o) => o.name.endsWith(".png") || o.name.endsWith(".webp")) ?? [];
  const others = status?.outputs.filter((o) => !images.includes(o)) ?? [];
  const missingTools = status && (!status.blender || !status.cad);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-6" onClick={onClose}>
      <div className="max-h-full w-full max-w-4xl overflow-y-auto rounded-3xl bg-surface p-6 shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Presentación">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-display text-[20px] font-semibold"><Clapperboard size={18} aria-hidden="true" />Presentación</h2>
            <p className="mt-1 text-muted">Renders, una hoja y archivos 3D hechos con las piezas reales del producto. Todo queda en tu computadora; nada se publica.</p>
          </div>
          <Button variant="plain" onClick={onClose} aria-label="Cerrar" title="Cerrar">
            <X size={16} />
          </Button>
        </div>

        {missingTools && (
          <p className="mt-4 rounded-2xl p-3 ring-2 ring-warn">
            {!status.blender ? "Blender no está instalado. Instálalo desde blender.org para crear renders y archivos de realidad aumentada. " : ""}
            {!status.cad ? "El motor CAD no está instalado (ejecuta tools/cad/setup.sh una vez)." : ""}
          </p>
        )}
        {status && status.scene.cad_missing > 0 && (
          <p className="mt-4 rounded-2xl p-3 ring-2 ring-warn">
            {status.scene.cad_missing} {status.scene.cad_missing === 1 ? "pieza no tiene" : "piezas no tienen"} malla CAD al día y se verán como cajas. Crea los archivos en la vista Archivos primero.
          </p>
        )}
        {status && (
          <p className="mt-3 text-[12px] text-muted">
            Escena: {status.scene.cad} piezas CAD, {status.scene.models} modelos listos, {status.scene.stand_ins} formas simples. Los cables no se dibujan.
          </p>
        )}

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {actions.map(({ kind, label, note, icon: Icon }) => (
            <button
              key={kind}
              type="button"
              disabled={!status || running || !!missingTools || status.pieces === 0}
              onClick={() => void start(kind)}
              className="flex items-start gap-3 rounded-2xl bg-active p-4 text-left hover:brightness-95 disabled:opacity-50"
            >
              <Icon size={18} className="mt-0.5 shrink-0" />
              <span>
                <span className="block font-medium">{label}</span>
                <span className="block text-[12px] text-muted">{note}</span>
              </span>
            </button>
          ))}
        </div>

        {status?.job && (status.job.state === "running" || status.job.state === "failed" || status.job.notes.length > 0 || status.job.state === "cancelled") && (
          <div className="mt-4 rounded-2xl p-4 ring-1 ring-line">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 font-medium">
                {running && <LoaderCircle size={15} className="animate-spin" />}
                {status.job.state === "failed" ? "No se pudo" : status.job.state === "cancelled" ? "Cancelado" : status.job.state === "done" ? "Listo" : status.job.message}
              </span>
              {running && (
                <Button variant="secondary" onClick={() => void cancel()}>
                  <X size={14} aria-hidden="true" /> Cancelar
                </Button>
              )}
            </div>
            {running && (
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-active" role="progressbar" aria-valuenow={Math.round(status.job.progress * 100)}>
                <div className="h-full bg-accent transition-all" style={{ width: `${Math.round(status.job.progress * 100)}%` }} />
              </div>
            )}
            {status.job.error && <p className="selectable mt-2 text-danger">{status.job.error}</p>}
            {status.job.notes.map((n, i) => (
              <p key={i} className="mt-1 text-warn">
                {n}
              </p>
            ))}
          </div>
        )}
        {error && <p className="selectable mt-4 rounded-2xl p-3 ring-2 ring-danger">{error}</p>}

        {images.length > 0 && (
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {images.map((f) => (
              <figure key={f.name}>
                <Preview project={project} file={f} />
                <figcaption className="mt-1 flex justify-between text-[12px] text-muted">
                  <span>{f.label}</span>
                  <span>{size(f.size)}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
        {others.length > 0 && (
          <ul className="mt-4 divide-y divide-line rounded-2xl ring-1 ring-line">
            {others.map((f) => (
              <li key={f.name} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span>
                  {f.label} <span className="text-[12px] text-muted">({size(f.size)})</span>
                </span>
                <span className="selectable text-[12px] text-muted">{f.name}</span>
              </li>
            ))}
          </ul>
        )}
        {status && status.outputs.length > 0 && (
          <div className="mt-4 flex justify-end">
            <Button variant="secondary" onClick={() => void rpc("render.reveal", { id: project })}>
              <FolderOpen size={14} aria-hidden="true" /> Mostrar en Finder
            </Button>
          </div>
        )}
        <p className="mt-4 text-[12px] text-muted">
          El USDZ para Quick Look se creó con Blender y no se ha probado en un iPhone. Los renders muestran el diseño, no el producto terminado.
        </p>
      </div>
    </div>
  );
}
