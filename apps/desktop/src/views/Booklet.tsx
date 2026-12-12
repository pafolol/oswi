import { BookOpen, ChevronLeft, ChevronRight, FileDown, LoaderCircle, RefreshCw, TriangleAlert, Hourglass } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import PdfWorker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Empty } from "../components/ui";
import { useStore } from "../lib/store";
import { rpc } from "../lib/transport";

GlobalWorkerOptions.workerPort = new PdfWorker();

const A4 = 297 / 210;
const RENDER_WIDTH = 1100;

function useBook(projectId: string, version: number, running: boolean) {
  const [book, setBook] = useState<{ id: string; doc: PDFDocumentProxy } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const data = useRef<{ id: string; text: string } | null>(null);

  useEffect(() => {
    if (running) return;
    let stale = false;
    setProblem(null);
    void (async () => {
      try {
        const text = await rpc<string>("booklet.data", { id: projectId });
        if (stale || (data.current?.id === projectId && data.current.text === text)) return;
        const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
        const doc = await getDocument({ data: bytes }).promise;
        if (stale) return;
        data.current = { id: projectId, text };
        setBook({ id: projectId, doc });
      } catch (error) {
        if (!stale) setProblem(error instanceof Error ? error.message : String(error));
      }
    })();
    return () => {
      stale = true;
    };
  }, [projectId, version, running, attempt]);

  return { doc: book?.id === projectId ? book.doc : null, problem, retry: () => setAttempt((n) => n + 1) };
}

function usePages(doc: PDFDocumentProxy | null, wanted: number[]) {
  const [images, setImages] = useState<{ doc: PDFDocumentProxy | null; urls: Record<number, string> }>({ doc: null, urls: {} });
  const queued = useRef(new Set<string>());
  const key = wanted.join(",");

  useEffect(() => {
    if (!doc) return;
    for (const number of wanted) {
      const id = `${doc.fingerprints[0]}-${number}`;
      if (number < 1 || number > doc.numPages || (images.doc === doc && images.urls[number]) || queued.current.has(id)) continue;
      queued.current.add(id);
      void (async () => {
        try {
          const page = await doc.getPage(number);
          const viewport = page.getViewport({ scale: RENDER_WIDTH / page.getViewport({ scale: 1 }).width });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({ canvas, viewport }).promise;
          const url = canvas.toDataURL("image/png");
          setImages((old) => ({ doc, urls: { ...(old.doc === doc ? old.urls : {}), [number]: url } }));
        } finally {
          queued.current.delete(id);
        }
      })();
    }
  }, [doc, key, images]);

  return (number: number) => (images.doc === doc ? images.urls[number] : undefined);
}

function Sheet({ number, url, side }: { number: number; url: string | undefined; side: "left" | "right" }) {
  const shade = side === "left" ? "linear-gradient(to left, #0000001f, transparent 9%)" : "linear-gradient(to right, #0000001f, transparent 9%)";
  return (
    <div className={`relative size-full overflow-hidden bg-white ${side === "left" ? "rounded-l-lg" : "rounded-r-lg"}`}>
      {url ? (
        <img src={url} alt={`Página ${number}`} draggable={false} className="size-full" />
      ) : (
        <div className="grid size-full place-items-center">
          <LoaderCircle size={22} aria-label="Cargando página" className="animate-spin text-[#9aa0b4] motion-reduce:animate-none" />
        </div>
      )}
      <div className="pointer-events-none absolute inset-0" style={{ background: shade }} />
    </div>
  );
}

/** Spread 0 is the cover on its own; spread n shows pages 2n and 2n + 1. */
const leftOf = (spread: number) => spread * 2;
const rightOf = (spread: number) => spread * 2 + 1;

export default function Booklet() {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const running = useStore((s) => s.snapshot!.running);
  const version = useStore((s) => s.snapshot!.events.at(-1)?.seq ?? 0);
  const empty = useStore((s) => s.snapshot!.guide.length === 0);
  const { doc, problem, retry } = useBook(projectId, version, running || empty);
  const reduced = useReducedMotion();
  const [at, setAt] = useState({ project: projectId, spread: 0 });
  const [turn, setTurn] = useState<{ from: number; to: number } | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [exporting, setExporting] = useState(false);
  const observer = useRef<ResizeObserver | null>(null);
  const stage = useCallback((node: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!node) return;
    observer.current = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.current.observe(node);
  }, []);

  const total = doc?.numPages ?? 0;
  const last = Math.floor(total / 2);
  const spread = Math.min(at.project === projectId ? at.spread : 0, last);
  const shown = turn?.to ?? spread;
  const near = [spread, shown, shown + 1, shown - 1].flatMap((s) => [leftOf(s), rightOf(s)]);
  const image = usePages(doc, near);

  const go = (to: number) => {
    const next = Math.max(0, Math.min(last, to));
    if (next === spread || turn) return;
    if (reduced || Math.abs(next - spread) > 1) setAt({ project: projectId, spread: next });
    else setTurn({ from: spread, to: next });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useStore.getState().workshopOpen || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement || e.metaKey) return;
      if (e.key === "ArrowRight") go(spread + 1);
      if (e.key === "ArrowLeft") go(spread - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const exportPdf = async () => {
    setExporting(true);
    await useStore.getState().run("booklet.open", { id: projectId });
    setExporting(false);
  };

  if (empty) return <Empty icon={BookOpen} title="Tu cuadernillo aún no está listo">Aparece cuando tu equipo diseñe las piezas.</Empty>;
  if (!doc) {
    if (problem)
      return (
        <Empty icon={TriangleAlert} title="No se pudo hacer el cuadernillo">
          {problem} Inténtalo otra vez; si sigue fallando, pídele a tu equipo que revise el diseño.
          <Button variant="secondary" className="mt-3" onClick={retry}>
            <RefreshCw size={16} aria-hidden="true" /> Intentar de nuevo
          </Button>
        </Empty>
      );
    return <Empty icon={running ? Hourglass : LoaderCircle} title={running ? "Tu cuadernillo ya viene" : "Dibujando tu cuadernillo…"}>{running ? "Se dibuja cuando tu equipo termine." : "Cada paso sale de tu diseño."}</Empty>;
  }

  const height = Math.max(0, Math.min(size.height, (size.width / 2) * A4));
  const width = height / A4;
  const forward = turn !== null && turn.to > turn.from;
  const under = turn ? (forward ? { left: turn.from, right: turn.to } : { left: turn.to, right: turn.from }) : { left: spread, right: spread };
  const closed = !turn && spread === 0;
  const page = (number: number, side: "left" | "right") =>
    number >= 1 && number <= total ? <Sheet number={number} url={image(number)} side={side} /> : null;
  const first = Math.max(1, leftOf(shown));
  const end = Math.min(total, rightOf(shown));

  return (
    <div className="board flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
        <p className="flex items-center gap-2 text-muted">
          <BookOpen size={16} aria-hidden="true" /> {running ? "Tu equipo sigue cambiando el diseño." : "Pasa las páginas con las flechas."}
        </p>
        <Button variant="primary" disabled={exporting || running} aria-busy={exporting} onClick={() => void exportPdf()}>
          {exporting ? <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <FileDown size={16} aria-hidden="true" />}
          Exportar PDF
        </Button>
      </div>
      <div className="min-h-0 flex-1 px-6 py-4">
        <div ref={stage} className="flex size-full items-center justify-center overflow-hidden">
          <motion.div className="relative" style={{ width: width * 2, height, perspective: 2400 }} initial={false} animate={{ x: closed ? -width / 2 : 0 }}>
            <button type="button" aria-label="Página anterior" disabled={spread === 0} onClick={() => go(spread - 1)} className="absolute top-0 left-0 block cursor-pointer disabled:cursor-default" style={{ width, height }}>
              <div className={`size-full ${leftOf(under.left) >= 1 ? "shadow-float" : ""}`}>{page(leftOf(under.left), "left")}</div>
            </button>
            <button type="button" aria-label="Página siguiente" disabled={spread === last} onClick={() => go(spread + 1)} className="absolute top-0 block cursor-pointer disabled:cursor-default" style={{ left: width, width, height }}>
              <div className={`size-full ${rightOf(under.right) <= total ? "shadow-float" : ""}`}>{page(rightOf(under.right), "right")}</div>
            </button>
            {turn && (
              <motion.div
                key={`${turn.from}-${turn.to}`}
                className="pointer-events-none absolute top-0"
                style={{ width, height, left: forward ? width : 0, transformOrigin: forward ? "left center" : "right center", transformStyle: "preserve-3d" }}
                initial={{ rotateY: 0 }}
                animate={{ rotateY: forward ? -180 : 180 }}
                transition={{ duration: 0.65, ease: [0.45, 0.05, 0.25, 1] }}
                onAnimationComplete={() => {
                  setAt({ project: projectId, spread: turn.to });
                  setTurn(null);
                }}
              >
                <div className="absolute inset-0 shadow-float" style={{ backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden" }}>
                  {page(forward ? rightOf(turn.from) : leftOf(turn.from), forward ? "right" : "left")}
                </div>
                <div className="absolute inset-0 shadow-float" style={{ backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden", transform: "rotateY(180deg)" }}>
                  {page(forward ? leftOf(turn.to) : rightOf(turn.to), forward ? "left" : "right")}
                </div>
              </motion.div>
            )}
          </motion.div>
        </div>
      </div>
      <div className="flex items-center gap-3 px-5 pb-4">
        <Button variant="secondary" className="!h-10 w-10 !px-0" aria-label="Retroceder una página" title="Página anterior" disabled={spread === 0} onClick={() => go(spread - 1)}>
          <ChevronLeft size={18} aria-hidden="true" />
        </Button>
        <input
          type="range"
          min={0}
          max={last}
          value={shown}
          aria-label="Ir a una página"
          onChange={(e) => {
            setTurn(null);
            setAt({ project: projectId, spread: Number(e.target.value) });
          }}
          className="flex-1 accent-[var(--accent)]"
        />
        <p className="min-w-28 text-center whitespace-nowrap tabular-nums text-muted">
          {first === end ? `Página ${first}` : `Páginas ${first}–${end}`} de {total}
        </p>
        <Button variant="secondary" className="!h-10 w-10 !px-0" aria-label="Avanzar una página" title="Página siguiente" disabled={spread === last} onClick={() => go(spread + 1)}>
          <ChevronRight size={18} aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
