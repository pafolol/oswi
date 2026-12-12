import { RefreshCw, Shirt } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { DownloadButton } from "../components/DownloadButton";
import { EmptyState } from "../components/kit";
import { Button } from "../components/ui";
import { readText } from "../lib/fileData";
import { useStore } from "../lib/store";
import type { PatternSheet } from "../lib/types";

const mm = (v: number) => Math.round(v * 10) / 10;

/// Same rule the CAD worker uses to name the nest files.
const slug = (fabric: string) => fabric.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "-").replace(/^-+|-+$/g, "") || "tela";

/** The worker's SVG, reduced to its viewBox and drawing so it scales to its card. Scripts and event handlers are dropped. */
function parseNest(text: string): { viewBox: string; inner: string } | null {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = doc.documentElement;
  if (root.nodeName !== "svg" || doc.querySelector("parsererror")) return null;
  root.querySelectorAll("script, foreignObject").forEach((n) => n.remove());
  root.querySelectorAll("*").forEach((n) => [...n.attributes].filter((a) => a.name.startsWith("on")).forEach((a) => n.removeAttribute(a.name)));
  return { viewBox: root.getAttribute("viewBox") ?? "0 0 100 100", inner: root.innerHTML };
}

function Nest({ project, path }: { project: string; path: string }) {
  const [nest, setNest] = useState<{ viewBox: string; inner: string } | "failed" | null>(null);
  useEffect(() => {
    let live = true;
    readText(project, path).then(
      (text) => live && setNest(parseNest(text) ?? "failed"),
      () => live && setNest("failed"),
    );
    return () => {
      live = false;
    };
  }, [project, path]);
  if (nest === "failed") return <p className="text-danger">No se pudo leer el dibujo. Genera los archivos de nuevo.</p>;
  if (!nest) return <div className="h-64 animate-pulse rounded-2xl bg-active" />;
  return <svg viewBox={nest.viewBox} className="w-full rounded-lg" style={{ maxHeight: 640 }} role="img" aria-label="Piezas del patrón acomodadas sobre el ancho de la tela" dangerouslySetInnerHTML={{ __html: nest.inner }} />;
}

function Sheet({ sheet, seam, project, files }: { sheet: PatternSheet; seam: number; project: string; files: { path: string; kind: string }[] }) {
  const name = useStore((s) => s.materials[sheet.fabric]?.name) ?? sheet.fabric;
  const select = useStore((s) => s.select);
  const selected = useStore((s) => s.selectedPart);
  const base = `pattern-${slug(sheet.fabric)}`;
  const find = (kind: string, ext: string) => files.find((f) => f.kind === kind && f.path === `${base}${ext}`)?.path;
  const svg = find("pattern_nest_svg", ".svg");
  const dxf = find("pattern_nest_dxf", ".dxf");
  const pdf = find("pattern_pdf", "-1a1.pdf");
  const metres = sheet.length_used_mm / 1000;
  const across = sheet.pieces.some((p) => Math.max(p.width_mm, p.height_mm) > sheet.fabric_width_mm);

  return (
    <section className="mt-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold">{name}</h2>
          <p className="text-muted">
            La tela mide {mm(sheet.fabric_width_mm)} mm de ancho. Con estas piezas necesitas <b className="font-semibold text-ink">{metres.toFixed(2)} m</b> de largo.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {dxf && (
            <DownloadButton project={project} path={dxf} title="Para cortadora láser, plotter o programas de diseño. Capas CUT, SEW y LABEL.">
              DXF
            </DownloadButton>
          )}
          {svg && (
            <DownloadButton project={project} path={svg} title="Dibujo vectorial a escala real, en milímetros">
              SVG
            </DownloadButton>
          )}
          {pdf && (
            <DownloadButton project={project} path={pdf} title="Para imprimir en casa en hojas A4 y pegarlas. Incluye hoja de prueba con un cuadrado de 10 cm.">
              PDF 1:1 en hojas A4
            </DownloadButton>
          )}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <figure className="rounded-3xl bg-raised p-4 shadow-float">
          {svg ? <Nest project={project} path={svg} /> : <p className="text-muted">Este patrón no tiene dibujo. Genera los archivos de nuevo.</p>}
          <figcaption className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-muted">
            <span className="inline-flex items-center gap-2">
              <svg width="28" height="8" aria-hidden>
                <line x1="0" y1="4" x2="28" y2="4" stroke="#c00" strokeWidth="2" />
              </svg>
              Línea de corte, con {mm(seam)} mm de margen
            </span>
            <span className="inline-flex items-center gap-2">
              <svg width="28" height="8" aria-hidden>
                <line x1="0" y1="4" x2="28" y2="4" stroke="#06c" strokeWidth="2" strokeDasharray="6 4" />
              </svg>
              Línea de costura
            </span>
          </figcaption>
        </figure>

        <div className="overflow-x-auto rounded-3xl bg-raised p-2 shadow-float">
          <table className="selectable w-full text-left tabular-nums">
            <thead className="text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Pieza</th>
                <th className="px-3 py-2 font-medium">Cortar (con margen)</th>
                <th className="px-3 py-2 font-medium">Terminada (costura)</th>
              </tr>
            </thead>
            <tbody>
              {sheet.pieces.map((p, i) => (
                <tr key={`${p.part}-${i}`} onClick={() => select(p.part)} className={`cursor-pointer border-t border-line hover:bg-active ${selected === p.part ? "bg-accent-soft" : ""}`}>
                  <td className="px-3 py-2 font-display text-[15px] font-semibold">
                    {p.label}
                    {p.approximate && <span className="ml-2 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-warn">aproximada</span>}
                  </td>
                  <td className="px-3 py-2">
                    {mm(p.width_mm)} × {mm(p.height_mm)} mm
                  </td>
                  <td className="px-3 py-2 text-muted">{p.sew_width_mm != null && p.sew_height_mm != null ? `${mm(p.sew_width_mm)} × ${mm(p.sew_height_mm)} mm` : `${mm(p.width_mm - 2 * seam)} × ${mm(p.height_mm - 2 * seam)} mm`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {across && <p className="mt-2 text-warn">Hay piezas más anchas que la tela. Hay que cortarlas en dos y unirlas con una costura.</p>}
    </section>
  );
}

export default function Pattern() {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const files = useStore((s) => s.snapshot!.files);
  const running = useStore((s) => s.snapshot!.running);
  const made = useStore((s) => s.snapshot!.fabrication !== null);
  const [busy, setBusy] = useState(false);
  const report = files?.cad?.patterns ?? null;
  const sheets = useMemo(() => report?.sheets ?? [], [report]);

  const generate = async () => {
    setBusy(true);
    await useStore.getState().run("files.generate", { id: projectId });
    await useStore.getState().refresh();
    setBusy(false);
  };
  const button = (
    <Button variant="primary" disabled={busy || running} onClick={() => void generate()}>
      <RefreshCw size={14} aria-hidden="true" className={busy ? "animate-spin" : ""} /> {busy ? "Generando…" : files ? "Generar de nuevo" : "Generar archivos"}
    </Button>
  );

  if (!made) return <div className="h-full [&>div]:h-full"><EmptyState icon={Shirt} title="Aún no hay piezas de tela">Aparecen a medida que tu equipo diseña las piezas.</EmptyState></div>;
  if (!files || !report) {
    return (
      <div className="grid h-full place-items-center p-8 text-center">
        <div className="max-w-96">
          <p className="font-display text-[17px] font-semibold">El patrón se crea con los archivos</p>
          <p className="mt-1 text-muted">El motor CAD aplana cada pieza de tela y las acomoda sobre el ancho de la tela.</p>
          {files?.cad_error && <p className="selectable mt-2 text-danger">{files.cad_error}</p>}
          <div className="mt-3">{button}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="board h-full overflow-y-auto p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold">Patrón de tela</h1>
          <p className="mt-1 max-w-xl text-muted">Las piezas planas acomodadas sobre el ancho de tu tela, con margen de costura de {mm(report.seam_allowance_mm)} mm por cada orilla.</p>
        </div>
        {button}
      </div>
      {files.outdated && <p className="mt-4 rounded-2xl p-3 ring-2 ring-warn">El diseño cambió después de generar este patrón. Vuelve a generarlo antes de cortar la tela.</p>}

      <div className={files.outdated ? "opacity-60" : ""}>
        {sheets.length === 0 && <p className="mt-4 text-muted">No se pudo armar ningún patrón. Revisa las notas.</p>}
        {sheets.map((sheet) => (
          <Sheet key={sheet.fabric} sheet={sheet} seam={report.seam_allowance_mm} project={projectId} files={files.files} />
        ))}

        <section className="mt-7 max-w-3xl">
          <h2 className="text-[17px] font-semibold">Antes de cortar</h2>
          <ul className="selectable mt-2 list-disc space-y-1.5 pl-5 text-muted">
            <li>El hilo de la tela (la dirección de los hilos) no se calcula. Las piezas se acomodaron sin respetar el hilo, y alguna puede ir girada un cuarto de vuelta. Marca el hilo a mano y reacomoda si importa.</li>
            {report.notes.map((note, i) => (
              <li key={i}>{note}</li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
