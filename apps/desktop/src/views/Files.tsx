import { Box, CircleCheck, Eye, FileSpreadsheet, FileStack, FileText, FolderOpen, Layers, Loader, PenTool, RefreshCw, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { BookletButton } from "../components/BookletButton";
import { FilePreview, previewable } from "../components/FilePreview";
import { PresentationButton } from "../components/PresentationButton";
import { fileKindIcon } from "../components/icons";
import { InlineBanner } from "../components/kit";
import { Button, Empty } from "../components/ui";
import { useStore } from "../lib/store";

const about: Record<string, string> = {
  step: "Modelo 3D para CAD y talleres de maquinado",
  stl: "Forma de una pieza, para imprimir en 3D o usar en CAD",
  "3mf": "Pieza lista para el laminador de una impresora 3D, en mm",
  dxf: "Contorno plano para fresadora CNC o cortadora láser",
  svg: "Cómo se acomodan las piezas en cada plancha",
  plate_3mf: "Plancha lista para el laminador, con las piezas colocadas",
  pattern_dxf: "Contorno de tela con línea de corte y de costura",
  pattern_nest_dxf: "Patrón acomodado sobre el ancho de la tela, para cortadora o plotter",
  pattern_nest_svg: "Patrón de tela acomodado, a escala real",
  pattern_pdf: "Patrón de tela a escala 1:1 para imprimir en hojas A4",
  glb: "Malla de una pieza para visores 3D",
  csv: "Hoja de cálculo",
  guide: "Instrucciones paso a paso",
};

export default function Files() {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const files = useStore((s) => s.snapshot!.files);
  const made = useStore((s) => s.snapshot!.fabrication !== null);
  const running = useStore((s) => s.snapshot!.running);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<string | null>(null);

  const generate = async () => {
    setBusy(true);
    await useStore.getState().run("files.generate", { id: projectId });
    await useStore.getState().refresh();
    setBusy(false);
  };

  if (!made) return <Empty icon={FileStack} title="Aún no hay archivos">Aparecen cuando hay piezas para hacer.</Empty>;
  const cad = files?.cad;
  const sound = cad && cad.overlaps.length === 0 && cad.parts.every((p) => p.valid);
  const warnings = cad?.parts.flatMap((p) => p.warnings) ?? [];

  return (
    <div className="board h-full overflow-y-auto p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2.5 text-[28px] leading-tight font-semibold">
            <FileStack size={22} className="text-muted" aria-hidden="true" /> Archivos
          </h1>
          <p className="mt-1 text-muted">Para mandar a un taller, a una impresora o a un programa CAD.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {files && (
            <Button variant="secondary" onClick={() => void useStore.getState().run("files.reveal", { id: projectId })}>
              <FolderOpen size={16} aria-hidden="true" /> Mostrar en Finder
            </Button>
          )}
          <BookletButton disabled={running} />
          <PresentationButton disabled={running} />
          <Button variant="primary" disabled={busy || running} onClick={() => void generate()}>
            {busy ? <Loader size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />} {busy ? "Generando…" : files ? "Generar de nuevo" : "Generar archivos"}
          </Button>
        </div>
      </div>

      {files?.outdated && <div className="mt-4"><InlineBanner tone="warn" title="El diseño cambió">Vuelve a generar los archivos antes de cortar o imprimir.</InlineBanner></div>}
      {files?.cad_error && <div className="mt-4"><InlineBanner tone="danger" title="El motor CAD falló">{files.cad_error}</InlineBanner></div>}
      {cad && !files?.outdated && (
        <p className={`mt-4 flex items-start gap-2 ${sound ? "text-muted" : "text-warn"}`}>
          {sound ? <CircleCheck size={16} className="mt-0.5 shrink-0 text-ok" aria-hidden="true" /> : <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />}
          <span>
            {sound ? `${cad.step_solids} ${cad.step_solids === 1 ? "pieza sólida" : "piezas sólidas"}, sin formas inválidas ni traslapes.` : "Hay formas inválidas o piezas que se traslapan. Pídele a tu equipo que las corrija."} No se calcula la resistencia.
          </span>
        </p>
      )}
      {warnings.map((w, i) => (
        <p key={i} className="mt-1 flex items-start gap-2 text-warn">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {w}
        </p>
      ))}

      <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
        {files?.files.map((f) => {
          const Kind = fileKindIcon[f.kind] ?? fileKindIcon.guide;
          return (
            <li key={f.path} className={`flex flex-wrap items-center gap-3 rounded-2xl bg-raised p-3 shadow-float ${shown === f.path ? "col-span-full" : ""} ${files.outdated ? "opacity-60" : ""}`}>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-active">
                <Kind size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="selectable block truncate font-semibold">{f.path}</span>
                <span className="line-clamp-2 block text-[12px] leading-snug text-muted" title={about[f.kind] ?? about.guide}>{about[f.kind] ?? about.guide}</span>
              </span>
              {previewable(f.kind) && (
                <button type="button" aria-pressed={shown === f.path} aria-label={`Ver ${f.path}`} title="Ver en 3D" onClick={() => setShown(shown === f.path ? null : f.path)} className={`grid size-8 shrink-0 place-items-center rounded-full ${shown === f.path ? "bg-accent text-accent-ink" : "bg-active text-muted hover:text-ink"}`}>
                  <Eye size={15} />
                </button>
              )}
              {shown === f.path && <FilePreview source={{ project: projectId, path: f.path }} className="h-64 w-full" />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
