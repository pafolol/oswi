import { Box, Check, Hammer, Lightbulb, Nut, TriangleAlert, type LucideIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { reducedMotion } from "../lib/assembly";
import { friendly, type Step } from "../lib/guide";
import { kindOf, kinds, lacking, sizeOf, toolIcon, trim, type Hardware, type Needs, type Segment } from "../lib/guideInfo";
import { useStore } from "../lib/store";
import type { Component, Part } from "../lib/types";
import { PartPicture } from "./PartPicture";

const HARDWARE = "#e07a10";

/** A flat silhouette of a part drawn to its real proportions, for parts we have no picture of. */
export function Silhouette({ part, catalog, size = 52 }: { part: Part; catalog: Record<string, Component>; size?: number }) {
  const dims = sizeOf(part, catalog);
  if (!dims) return <span className="grid place-items-center rounded-xl bg-active text-faint" style={{ width: size, height: size * 0.78 }}>?</span>;
  const [a, b] = [...dims].sort((x, y) => y - x);
  const thin = Math.min(...dims);
  const w = size;
  const h = Math.max(7, Math.min(size, (b / a) * size));
  const round = part.custom?.shape === "cylinder";
  const colour = part.custom?.color ?? "#c9ccd8";
  return (
    <svg width={size + 4} height={size * 0.78 + 4} viewBox={`-2 -2 ${size + 4} ${size * 0.78 + 4}`} aria-hidden>
      <g transform={`translate(0 ${(size * 0.78 - h) / 2})`}>
        <rect width={w} height={h} rx={round ? Math.min(w, h) / 2 : 2.5} fill={colour} stroke="#181a2e" strokeOpacity={0.55} strokeWidth={1.4} />
        {!round && thin / a < 0.2 && <rect x={0} y={h - 3} width={w} height={3} rx={1.5} fill="#181a2e" fillOpacity={0.14} />}
      </g>
    </svg>
  );
}

/** Pictogram of a screw, dowel or bolt in the booklet's orange. */
export function HardwareIcon({ kind, size = 34 }: { kind: Hardware["kind"]; size?: number }) {
  const common = { fill: "none", stroke: HARDWARE, strokeWidth: 2.2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      <g transform="rotate(-40 20 20)">
        {kind === "screw" && (
          <>
            <path d="M12 12h16v3.5a8 8 0 0 1-16 0z" {...common} fill="#e07a1022" />
            <path d="M20 19v19" {...common} />
            <path d="M16.5 24.5l7-2.5M16.5 29l7-2.5M16.5 33.5l7-2.5" {...common} strokeWidth={1.6} />
          </>
        )}
        {kind === "dowel" && (
          <>
            <rect x="14" y="5" width="12" height="30" rx="4" {...common} fill="#e07a1022" />
            <path d="M14 14h12M14 20h12M14 26h12" {...common} strokeWidth={1.4} />
          </>
        )}
        {kind === "bolt" && (
          <>
            <path d="M14 6h12l3 4-3 4H14l-3-4z" {...common} fill="#e07a1022" />
            <path d="M20 14v22" {...common} />
            <rect x="15" y="26" width="10" height="5" rx="1" {...common} strokeWidth={1.6} />
          </>
        )}
      </g>
    </svg>
  );
}

function Group({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-col gap-1">
      <p className="flex items-center gap-1 text-[12px] font-medium text-muted"><Icon size={14} aria-hidden="true" />{title}</p>
      <div className="flex items-start gap-2.5">{children}</div>
    </div>
  );
}

/** What to have in hand for this step: parts with their letters, hardware with exact counts and sizes, and tools. */
export function NeedsStrip({ needs, tint }: { needs: Needs; tint: string }) {
  const catalog = useStore((s) => s.catalog);
  const labels = useStore((s) => s.snapshot!.fabrication?.cuts);
  const missing = useStore((s) => s.snapshot!.missingTools);
  const letter = (id: string) => labels?.find((c) => c.parts.includes(id))?.label;
  if (!needs.parts.length && !needs.hardware.length && !needs.tools.length)
    return <p className="px-4 py-2.5 text-[13px] text-muted">Este paso no necesita piezas ni herramientas nuevas.</p>;
  return (
    <div className="flex items-start gap-5 overflow-x-auto px-4 py-2.5" role="list" aria-label="Lo que necesitas para este paso">
      {needs.parts.length > 0 && (
        <Group icon={Box} title={needs.parts.length === 1 ? "Pieza" : "Piezas"}>
          {needs.parts.slice(0, 8).map((p) => (
            <div key={p.id} role="listitem" className="flex w-[78px] flex-col items-center gap-1 text-center" title={`${friendly(p.name)}${sizeOf(p, catalog) ? `, ${sizeOf(p, catalog)!.map((v) => trim(v)).join(" × ")} mm` : ""}`}>
              <span className="relative grid h-[50px] w-full place-items-center rounded-xl border border-line bg-raised">
                {p.custom ? <Silhouette part={p} catalog={catalog} size={46} /> : <PartPicture catalogId={p.catalog_id} className="!size-full !rounded-xl" />}
                {letter(p.id) && (
                  <span className="absolute -top-1.5 -left-1.5 grid size-5 place-items-center rounded-full text-[11px] font-bold text-white" style={{ background: tint }}>
                    {letter(p.id)}
                  </span>
                )}
              </span>
              <span className="line-clamp-2 text-[12px] leading-tight">{friendly(p.name)}</span>
            </div>
          ))}
          {needs.parts.length > 8 && <span className="self-center text-[12px] text-muted">y {needs.parts.length - 8} más</span>}
        </Group>
      )}
      {needs.hardware.length > 0 && (
        <Group icon={Nut} title="Tornillería">
          {needs.hardware.map((h) => (
            <div key={h.key} role="listitem" className="flex w-[84px] flex-col items-center gap-1 text-center">
              <span className="relative grid h-[50px] w-full place-items-center rounded-xl border border-line bg-raised">
                <HardwareIcon kind={h.kind} />
                <span className="absolute -top-1.5 -right-1.5 rounded-full px-1.5 text-[12px] font-bold text-white tabular-nums" style={{ background: HARDWARE }}>
                  {h.count}×
                </span>
              </span>
              <span className="text-[12px] leading-tight">
                {h.name}
                <span className="block text-muted tabular-nums">{h.size}</span>
              </span>
            </div>
          ))}
        </Group>
      )}
      {needs.tools.length > 0 && (
        <Group icon={Hammer} title="Herramientas">
          {needs.tools.map((t) => {
            const Icon = toolIcon(t);
            const absent = lacking(t, missing);
            return (
              <div key={t} role="listitem" className="flex w-[78px] flex-col items-center gap-1 text-center" title={absent ? "Según tu taller, esta te falta" : undefined}>
                <span className={`grid h-[50px] w-full place-items-center rounded-xl border bg-raised ${absent ? "border-warn ring-1 ring-warn" : "border-line"}`}>
                  <Icon size={22} strokeWidth={1.7} className={absent ? "text-warn" : "text-ink"} />
                </span>
                <span className="line-clamp-2 text-[12px] leading-tight">{t}</span>
                {absent && <span className="-mt-0.5 text-[11px] font-semibold text-warn">Te falta</span>}
              </div>
            );
          })}
        </Group>
      )}
    </div>
  );
}

export function Callout({ tone, children }: { tone: "warn" | "tip"; children: ReactNode }) {
  const warn = tone === "warn";
  const Icon = warn ? TriangleAlert : Lightbulb;
  return (
    <div className={`flex gap-2.5 rounded-2xl p-3 ${warn ? "ring-2 ring-warn" : "bg-accent-soft"}`} role={warn ? "alert" : "note"}>
      <Icon size={17} className={`mt-0.5 shrink-0 ${warn ? "text-warn" : "text-accent"}`} />
      <div>
        <p className="mb-0.5 font-semibold">{warn ? "Cuidado" : "Un consejo"}</p>
        {children}
      </div>
    </div>
  );
}

/** One tile per step, grouped under its subassembly, with the subassembly's own progress as a line above. */
export function Filmstrip({ all, segments, index, done, onGo }: { all: Step[]; segments: Segment[]; index: number; done: string[]; onGo: (i: number) => void }) {
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ inline: "center", block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
  }, [index]);
  return (
    <nav aria-label="Pasos de la guía" className="flex shrink-0 items-end gap-3 overflow-x-auto px-4 pt-2 pb-2.5">
      {segments.map((seg) => {
        const ids = all.slice(seg.from, seg.to + 1);
        const finished = ids.filter((s) => done.includes(s.id)).length;
        const here = index >= seg.from && index <= seg.to;
        return (
          <div key={`${seg.label}-${seg.from}`} className="shrink-0">
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <p className={`max-w-[26ch] truncate text-[12px] ${here ? "font-semibold text-ink" : "text-muted"}`} title={seg.label}>
                {seg.label}
              </p>
              <p className="text-[11px] text-muted tabular-nums">{finished}/{ids.length}</p>
            </div>
            <div className="mb-1.5 h-1 overflow-hidden rounded-full bg-active" aria-hidden>
              <div className="h-full rounded-full bg-ok transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${(finished / ids.length) * 100}%` }} />
            </div>
            <div className="flex gap-1.5">
              {ids.map((s, k) => {
                const i = seg.from + k;
                const kind = kinds[kindOf(s)];
                const Icon = kind.icon;
                const active = i === index;
                const ticked = done.includes(s.id);
                return (
                  <button
                    key={s.id}
                    ref={active ? current : undefined}
                    type="button"
                    onClick={() => onGo(i)}
                    aria-current={active ? "step" : undefined}
                    aria-label={`Paso ${i + 1}, ${kind.label}${ticked ? ", hecho" : ""}`}
                    title={`${i + 1}. ${kind.label}`}
                    className={`relative flex h-[50px] w-[58px] shrink-0 flex-col items-center justify-center rounded-xl border transition-colors ${active ? "bg-raised shadow-float" : "border-line bg-transparent hover:bg-active"}`}
                    style={active ? { borderColor: kind.color, boxShadow: `0 0 0 1.5px ${kind.color}` } : undefined}
                  >
                    <Icon size={18} strokeWidth={1.8} style={{ color: kind.color }} />
                    <span className={`text-[11px] tabular-nums ${active ? "font-bold" : "text-muted"}`}>{i + 1}</span>
                    {ticked && (
                      <span className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-ok text-white">
                        <Check size={10} strokeWidth={3} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
