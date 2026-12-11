import { Box, FileSpreadsheet, FileText, FolderOpen, Layers, PenTool, RefreshCw } from "lucide-react";
import { useState } from "react";
import { BookletButton } from "../components/BookletButton";
import { Button, Empty } from "../components/ui";
import { useStore } from "../lib/store";

const about: Record<string, { label: string; icon: typeof Box }> = {
  step: { label: "3D model for CAD programs and machine shops", icon: Box },
  stl: { label: "Shape of one part, for 3D printing or CAD", icon: Layers },
  dxf: { label: "Flat outline for a CNC router or laser cutter", icon: PenTool },
  svg: { label: "How the pieces fit on each sheet", icon: PenTool },
  csv: { label: "Spreadsheet", icon: FileSpreadsheet },
  guide: { label: "Step-by-step instructions", icon: FileText },
};

export default function Files() {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const files = useStore((s) => s.snapshot!.files);
  const made = useStore((s) => s.snapshot!.fabrication !== null);
  const running = useStore((s) => s.snapshot!.running);
  const [busy, setBusy] = useState(false);

  const generate = async () => {
    setBusy(true);
    await useStore.getState().run("files.generate", { id: projectId });
    await useStore.getState().refresh();
    setBusy(false);
  };

  if (!made) return <Empty title="No files yet">Manufacturing files appear once there are parts to make.</Empty>;
  const cad = files?.cad;
  const sound = cad && cad.overlaps.length === 0 && cad.parts.every((p) => p.valid);
  const warnings = cad?.parts.flatMap((p) => p.warnings) ?? [];

  return (
    <div className="board h-full overflow-y-auto p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold">Files</h1>
          <p className="mt-1 text-muted">Real files you can send to a shop, a printer or a CAD program.</p>
        </div>
        <div className="flex gap-2">
          {files && (
            <Button variant="secondary" onClick={() => void useStore.getState().run("files.reveal", { id: projectId })}>
              <FolderOpen size={15} /> Show in Finder
            </Button>
          )}
          <BookletButton disabled={running} />
          <Button variant="primary" disabled={busy || running} onClick={() => void generate()}>
            <RefreshCw size={15} className={busy ? "animate-spin" : ""} /> {busy ? "Building…" : files ? "Build again" : "Build files"}
          </Button>
        </div>
      </div>

      {files?.outdated && <p className="mt-4 rounded-2xl p-3 ring-2 ring-warn">The design changed after these files were made. Build them again before you cut or print.</p>}
      {files?.cad_error && <p className="selectable mt-4 rounded-2xl p-3 ring-2 ring-danger">{files.cad_error}</p>}
      {cad && !files?.outdated && (
        <p className="mt-4 text-muted">
          {sound ? `The CAD engine built ${cad.step_solids} solid parts and found no invalid shapes or overlaps.` : "The CAD engine found invalid shapes or overlapping parts. Ask your team to fix them."}{" "}
          Strength is not calculated.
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
            <li key={f.path} className={`flex items-center gap-3 rounded-2xl bg-raised p-3 shadow-float ${files.outdated ? "opacity-60" : ""}`}>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-active">
                <kind.icon size={18} />
              </span>
              <span className="min-w-0">
                <span className="selectable block truncate font-semibold">{f.path}</span>
                <span className="block truncate text-[12.5px] text-muted">{kind.label}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
