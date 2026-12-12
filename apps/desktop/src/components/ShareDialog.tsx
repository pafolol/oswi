import { Check, Copy, Link2, Loader2, QrCode, RefreshCw, Share2, X } from "lucide-react";
import QRCode from "qrcode";
import { useRef, useState } from "react";
import { assemblySteps, steps } from "../lib/guide";
import { shareDesign } from "../lib/share";
import { useStore } from "../lib/store";
import { Button } from "./ui";

type Shared = { status: "loading" } | { status: "ready"; url: string; qr: string } | { status: "error"; message: string };

export function ShareDialog() {
  const hasParts = useStore((s) => (s.snapshot?.graph.parts.length ?? 0) > 0);
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const attempt = useRef(0);
  const [shared, setShared] = useState<Shared>({ status: "loading" });
  const [copied, setCopied] = useState(false);

  // Every call uploads a fresh snapshot; a late answer from an earlier call is ignored.
  const upload = async () => {
    const id = ++attempt.current;
    const snapshot = useStore.getState().snapshot;
    if (!snapshot) return;
    setShared({ status: "loading" });
    setCopied(false);
    try {
      const guide = assemblySteps(steps(snapshot.guide, snapshot.graph, snapshot.fabrication?.steps ?? []));
      const url = await shareDesign(snapshot.project, snapshot.graph, guide);
      const svg = await QRCode.toString(url, { type: "svg", margin: 1 });
      if (id === attempt.current) setShared({ status: "ready", url, qr: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` });
    } catch (error) {
      if (id === attempt.current) setShared({ status: "error", message: error instanceof Error ? error.message : String(error) });
    }
  };

  const open = () => {
    dialog.current?.showModal();
    void upload();
  };

  const copy = async () => {
    if (shared.status !== "ready") return;
    try {
      await navigator.clipboard.writeText(shared.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      field.current?.select();
    }
  };

  return (
    <>
      <Button
        variant="secondary"
        disabled={!hasParts}
        onClick={open}
        title={hasParts ? "Compartir este diseño" : "Agrega piezas al diseño para poder compartirlo"}
        className="absolute bottom-3 left-3 z-10 !bg-glass shadow-float backdrop-blur-xl"
      >
        <Share2 size={14} /> Compartir
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="share-title"
        onClose={() => attempt.current++}
        onClick={(e) => e.target === dialog.current && dialog.current.close()}
        className="m-auto w-[min(92vw,380px)] rounded-3xl bg-raised p-5 text-ink shadow-float backdrop:bg-black/40"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="share-title" className="flex items-center gap-2 font-display text-[17px] font-semibold">
            <Share2 size={18} aria-hidden="true" />Compartir diseño
          </h2>
          <Button onClick={() => dialog.current?.close()} aria-label="Cerrar" title="Cerrar">
            <X size={16} />
          </Button>
        </div>

        <div className="mx-auto mt-4 grid size-56 place-items-center rounded-2xl bg-white p-2" aria-busy={shared.status === "loading"}>
          {shared.status === "ready" && <img src={shared.qr} alt="Código QR con el link del diseño" className="size-full" />}
          {shared.status === "loading" && (
            <span role="status" className="flex flex-col items-center gap-2 text-[13px] text-[#5f6480]">
              <Loader2 size={22} className="animate-spin motion-reduce:animate-none" />
              Subiendo diseño…
            </span>
          )}
          {shared.status === "error" && <span className="flex flex-col items-center gap-1 px-3 text-center text-[13px] text-[#5f6480]"><QrCode size={22} aria-hidden="true" />Sin código QR</span>}
        </div>

        {shared.status === "error" && (
          <div role="alert" className="mt-4 text-center">
            <p className="selectable text-danger">{shared.message}</p>
            <Button variant="secondary" className="mt-3" onClick={() => void upload()}>
              <RefreshCw size={14} aria-hidden="true" /> Reintentar
            </Button>
          </div>
        )}

        {shared.status !== "error" && (
          <>
            <label htmlFor="share-link" className="mt-4 flex items-center gap-1.5 text-[12px] font-medium text-muted">
              <Link2 size={14} aria-hidden="true" />Link del diseño
            </label>
            <div className="mt-1 flex items-center gap-2">
              <input
                id="share-link"
                ref={field}
                readOnly
                disabled={shared.status !== "ready"}
                value={shared.status === "ready" ? shared.url : ""}
                placeholder="Preparando el link…"
                onFocus={(e) => e.currentTarget.select()}
                className="selectable h-9 min-w-0 flex-1 rounded-full bg-active px-3 text-[13px] text-ellipsis disabled:opacity-60"
              />
              <Button variant="primary" className="!h-9" disabled={shared.status !== "ready"} onClick={() => void copy()}>
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span aria-live="polite">{copied ? "Copiado" : "Copiar link"}</span>
              </Button>
            </div>
            <p className="mt-3 text-[12px] text-muted">Escanéalo con OSWI en el iPhone para verlo en AR, o pega el link en OSWI escritorio. Cualquiera con el link ve el diseño y su firmware: no dejes contraseñas de WiFi en el código.</p>
          </>
        )}
      </dialog>
    </>
  );
}
