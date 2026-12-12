import { Printer, X } from "lucide-react";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { colorName, friendly, type Step } from "../lib/guide";
import { kindOf, kinds, needsOf, sectionOf, sizeOf, splitTips, titleOf, trim } from "../lib/guideInfo";
import { useStore } from "../lib/store";
import { Button } from "./ui";
import { HardwareIcon, Silhouette } from "./GuideParts";

/** Plain lines for the steps that the live guide explains with widgets. */
function linesOf(step: Step, names: (id: string) => string): string[] {
  switch (step.kind) {
    case "fab":
      return step.step.details;
    case "gather":
      return ["Reúne todas las piezas de la lista y márcalas a medida que las consigas."];
    case "make":
      return step.parts.map((p) => `${friendly(p.name)}: ${p.custom!.size.map((v) => Math.round(v)).join(" × ")} mm`);
    case "place":
      return [`Pon ${friendly(step.part.name)} donde lo muestra la imagen. Con cinta o pegamento queda sujeta para un primer armado.`];
    case "install":
      return step.part.bought?.install ? [step.part.bought.install] : [];
    case "check":
      return ["Revisa los cables uno por uno. Mantén la energía apagada hasta el final."];
    case "wire":
      return [
        `Toma un cable ${colorName(step.wire.color)}.`,
        `Un extremo va en el pin ${step.wire.from.pin} de ${names(step.wire.from.part)}.`,
        `El otro extremo va en el pin ${step.wire.to.pin} de ${names(step.wire.to.part)}.`,
      ];
    case "program":
      return ["Compila el programa y cárgalo en la placa."];
    case "test":
      return ["Revisa tus cables una vez más y luego dale energía. Si algo se calienta o huele raro, desconéctalo de inmediato."];
  }
}

/** Every step as one illustrated sheet, ready for the browser's print dialog. */
export function PrintSheet({ all, onClose }: { all: Step[]; onClose: () => void }) {
  const graph = useStore((s) => s.snapshot!.graph);
  const catalog = useStore((s) => s.catalog);
  const project = useStore((s) => s.snapshot!.project);
  const cuts = useStore((s) => s.snapshot!.fabrication?.cuts);
  const missing = useStore((s) => s.snapshot!.missingTools);
  const letter = (id: string) => cuts?.find((c) => c.parts.includes(id))?.label;
  const names = (id: string) => friendly(graph.parts.find((p) => p.id === id)?.name ?? "pieza");

  useEffect(() => {
    document.body.classList.add("printing-guide");
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => {
      document.body.classList.remove("printing-guide");
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);

  return createPortal(
    <div className="guide-print fixed inset-0 z-50 overflow-y-auto bg-chrome" role="dialog" aria-label="Vista de impresión de la guía">
      <div className="sticky top-0 z-10 flex items-center gap-3 bg-glass px-5 py-3 backdrop-blur-xl print:hidden">
        <p className="min-w-0 flex-1 font-semibold">Vista de impresión, {all.length} pasos</p>
        <Button variant="primary" onClick={() => window.print()}>
          <Printer size={14} aria-hidden="true" /> Imprimir
        </Button>
        <Button variant="secondary" onClick={onClose}>
          <X size={14} aria-hidden="true" /> Cerrar
        </Button>
      </div>
      <div className="mx-auto max-w-[210mm] bg-white p-[10mm] text-[#1d2033] shadow-float print:max-w-none print:p-0 print:shadow-none">
        <header className="mb-5 border-b-2 border-[#1d2033] pb-3">
          <h1 className="text-[24px] font-bold">{project.name}</h1>
          <p className="text-[13px] text-[#6b7085]">Guía de armado, {all.length} pasos</p>
        </header>
        <ol className="grid grid-cols-2 gap-x-5 gap-y-4 print:gap-y-3">
          {all.map((step, i) => {
            const kind = kinds[kindOf(step)];
            const needs = needsOf(step, graph.parts);
            const { lines, tips } = splitTips(linesOf(step, names));
            const safety = step.kind === "fab" ? step.step.safety : null;
            const lacks = (t: string) => missing.some((m) => t.toLowerCase().includes(m.name.toLowerCase()) || m.name.toLowerCase().includes(t.toLowerCase()));
            return (
              <li key={step.id} className="flex break-inside-avoid flex-col gap-2 rounded-xl border border-[#c9ccd8] p-3 text-[12px] leading-snug">
                <div className="flex items-start gap-2.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg text-[19px] font-bold text-white tabular-nums" style={{ background: kind.color, printColorAdjust: "exact" }}>
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] text-[#6b7085]">
                      {kind.label}
                      {sectionOf(step) !== kind.label && `, ${sectionOf(step)}`}
                    </p>
                    <h2 className="text-[14px] leading-tight font-bold">{titleOf(step, graph.parts)}</h2>
                  </div>
                </div>
                {needs.parts.length > 0 && (
                  <div className="flex flex-wrap gap-2 rounded-lg bg-[#f3f4f8] p-2" style={{ printColorAdjust: "exact" }}>
                    {needs.parts.slice(0, 6).map((p) => (
                      <span key={p.id} className="flex w-[64px] flex-col items-center text-center text-[10.5px] leading-tight">
                        {p.custom ? <Silhouette part={p} catalog={catalog} size={38} /> : <span className="h-[30px]" />}
                        <span>
                          {letter(p.id) && <b className="mr-0.5">{letter(p.id)}</b>}
                          {friendly(p.name)}
                        </span>
                        {sizeOf(p, catalog) && <span className="text-[#6b7085]">{sizeOf(p, catalog)!.map((v) => trim(v)).join(" × ")}</span>}
                      </span>
                    ))}
                  </div>
                )}
                {needs.hardware.length > 0 && (
                  <ul className="flex flex-wrap gap-x-3 gap-y-1">
                    {needs.hardware.map((h) => (
                      <li key={h.key} className="flex items-center gap-1 font-semibold text-[#e07a10]">
                        <HardwareIcon kind={h.kind} size={22} />
                        {h.count}× {h.name} <span className="font-normal">{h.size}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {needs.tools.length > 0 && (
                  <p className="text-[#6b7085]">
                    <b className="text-[#1d2033]">Herramientas:</b> {needs.tools.map((t) => (lacks(t) ? `${t} (te falta)` : t)).join(", ")}
                  </p>
                )}
                {lines.length > 0 && (
                  <ol className="list-decimal space-y-0.5 pl-4">
                    {lines.map((l, k) => (
                      <li key={k}>{l}</li>
                    ))}
                  </ol>
                )}
                {safety && (
                  <p className="rounded-lg border-2 border-[#b06f00] p-1.5">
                    <b>Cuidado:</b> {safety}
                  </p>
                )}
                {tips.map((t, k) => (
                  <p key={k} className="rounded-lg bg-[#eef0ff] p-1.5" style={{ printColorAdjust: "exact" }}>
                    <b>Consejo:</b> {t}
                  </p>
                ))}
                {step.kind === "fab" && (
                  <p className="text-[#6b7085]">
                    <b className="text-[#1d2033]">Terminas cuando:</b> {step.step.done_when}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </div>,
    document.body,
  );
}
