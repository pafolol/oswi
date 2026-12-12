import { Box, Eye, FileSpreadsheet, FileText, FolderOpen, Layers, PenTool, RefreshCw } from "lucide-react";
import { useState } from "react";
import { BookletButton } from "../components/BookletButton";
import { FilePreview, previewable } from "../components/FilePreview";
import { PresentationButton } from "../components/PresentationButton";
import { Button, Empty } from "../components/ui";
import { useStore } from "../lib/store";

const about: Record<string, { label: string; icon: typeof Box }> = {
  step: { label: "Modelo 3D para programas CAD y talleres de maquinado", icon: Box },
  stl: { label: "Forma de una pieza, para imprimir en 3D o usar en CAD", icon: Layers },
  "3mf": { label: "Pieza lista para el laminador de una impresora 3D, en milímetros", icon: Layers },
  dxf: { label: "Contorno plano para una fresadora CNC o cortadora láser", icon: PenTool },
  svg: { label: "Cómo se acomodan las piezas en cada plancha", icon: PenTool },
  plate_3mf: { label: "Plancha lista para el laminador, con las piezas ya colocadas", icon: Layers },
  pattern_dxf: { label: "Contorno de una pieza de tela, con línea de corte y de costura", icon: PenTool },
  pattern_nest_dxf: { label: "Patrón de tela acomodado sobre su ancho, para cortadora o plotter", icon: PenTool },
  pattern_nest_svg: { label: "Dibujo del patrón de tela acomodado, a escala real", icon: PenTool },
  pattern_pdf: { label: "Patrón de tela a escala 1:1 para imprimir en hojas A4", icon: FileText },
  glb: { label: "Malla de una pieza para visores 3D", icon: Box },
  csv: { label: "Hoja de cálculo", icon: FileSpreadsheet },
  guide: { label: "Instrucciones paso a paso", icon: FileText },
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

  if (!made) return <Empty title="Aún no hay archivos">Los archivos de fabricación aparecen cuando hay piezas para hacer.</Empty>;
  const cad = files?.cad;
  const sound = cad && cad.overlaps.length === 0 && cad.parts.every((p) => p.valid);
  const warnings = cad?.parts.flatMap((p) => p.warnings) ?? [];

  return (
    <div className="board h-full overflow-y-auto p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold">Archivos</h1>
          <p className="mt-1 text-muted">Archivos reales que puedes mandar a un taller, a una impresora o a un programa CAD.</p>
        </div>
        <div className="flex gap-2">
          {files && (
            <Button variant="secondary" onClick={() => void useStore.getState().run("files.reveal", { id: projectId })}>
              <FolderOpen size={15} /> Mostrar en Finder
            </Button>
          )}
          <BookletButton disabled={running} />
          <PresentationButton disabled={running} />
          <Button variant="primary" disabled={busy || running} onClick={() => void generate()}>
            <RefreshCw size={15} className={busy ? "animate-spin" : ""} /> {busy ? "Generando…" : files ? "Generar de nuevo" : "Generar archivos"}
          </Button>
        </div>
      </div>

      {files?.outdated && <p className="mt-4 rounded-2xl p-3 ring-2 ring-warn">El diseño cambió después de generar estos archivos. Vuelve a generarlos antes de cortar o imprimir.</p>}
      {files?.cad_error && <p className="selectable mt-4 rounded-2xl p-3 ring-2 ring-danger">{files.cad_error}</p>}
      {cad && !files?.outdated && (
        <p className="mt-4 text-muted">
          {sound ? `El motor CAD armó ${cad.step_solids} ${cad.step_solids === 1 ? "pieza sólida" : "piezas sólidas"} y no encontró formas inválidas ni traslapes.` : "El motor CAD encontró formas inválidas o piezas que se traslapan. Pídele a tu equipo que las corrija."}{" "}
          No se calcula la resistencia.
        </p>
      )}
      {warnings.map((w, i) => (
        <p key={i} className="mt-1 text-warn">
          {w}
        </p>
      ))}

      <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
        {files?.files.map((f) => {
          const kind = about[f.kind] ?? about.guide;
          return (
            <li key={f.path} className={`flex flex-wrap items-center gap-3 rounded-2xl bg-raised p-3 shadow-float ${shown === f.path ? "col-span-full" : ""} ${files.outdated ? "opacity-60" : ""}`}>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-active">
                <kind.icon size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="selectable block truncate font-semibold">{f.path}</span>
                <span className="block truncate text-[12.5px] text-muted">{kind.label}</span>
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
