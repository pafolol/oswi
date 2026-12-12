import { Package, Printer, Ruler, Scissors, TriangleAlert } from "lucide-react";
import { familyIcon } from "../components/icons";
import { Empty } from "../components/ui";
import { useStore } from "../lib/store";
import { swatch } from "../lib/textures";
import type { Stock } from "../lib/types";

const mm = (v: number) => Math.round(v * 10) / 10;

function Material({ id, name }: { id: string | undefined; name: string }) {
  const family = useStore((s) => (id ? s.materials[id]?.family : undefined));
  const Icon = family ? familyIcon[family] : undefined;
  return (
    <span className="inline-flex items-center gap-1.5">
      {Icon && <Icon size={14} aria-hidden="true" />}
      {name}
    </span>
  );
}

function Sheet({ stock, index }: { stock: Stock; index: number }) {
  const selected = useStore((s) => s.selectedPart);
  const url = swatch(stock.material);
  const id = `wood-${stock.material}-${index}`;
  const { length_mm: L, width_mm: W } = stock;
  const board = stock.form === "board";
  return (
    <figure className="rounded-3xl bg-raised p-4 shadow-float">
      <svg viewBox={`-6 -6 ${L + 12} ${W + 12}`} className="w-full" style={{ maxHeight: board ? 56 : 340 }} preserveAspectRatio="xMinYMid meet">
        {url && (
          <defs>
            <pattern id={id} patternUnits="userSpaceOnUse" width="620" height="620">
              <image href={url} width="620" height="620" />
            </pattern>
          </defs>
        )}
        <rect width={L} height={W} rx="6" fill="var(--active)" stroke="var(--line)" strokeWidth="4" />
        {stock.pieces[index].placements.map((p) => (
          <g key={p.part} className="cursor-pointer" onClick={() => useStore.getState().select(p.part)}>
            <rect x={p.x} y={p.y} width={p.length} height={p.width} fill={url ? `url(#${id})` : "#e8d4b0"} stroke={selected === p.part ? "var(--accent)" : "#7a5530"} strokeWidth={selected === p.part ? 16 : 4} />
            <text x={p.x + p.length / 2} y={p.y + p.width / 2} textAnchor="middle" dominantBaseline="central" fontSize={Math.max(34, Math.min(80, p.width / 3))} fontWeight="700" fill="#3a2410">
              {p.label}
              {p.width > 220 && p.length > 380 && (
                <tspan fontSize="42" fontWeight="500" x={p.x + p.length / 2} dy="70">
                  {mm(p.length)} × {mm(p.width)}
                </tspan>
              )}
            </text>
          </g>
        ))}
      </svg>
      <figcaption className="mt-2 flex items-center gap-1.5 text-muted">
        <Ruler size={14} aria-hidden="true" />
        {board ? "Tabla" : "Plancha"} {index + 1} de {stock.pieces.length}, {mm(L)} × {mm(W)} mm
      </figcaption>
    </figure>
  );
}

export default function CutList() {
  const plan = useStore((s) => s.snapshot!.fabrication);
  const selected = useStore((s) => s.selectedPart);
  if (!plan?.cuts.length) return <Empty icon={Scissors} title="Aún no hay piezas para cortar">Aparecen cuando tu equipo diseña las piezas.</Empty>;
  const printOnly = plan.stock.every((s) => s.form === "filament");
  const Head = printOnly ? Printer : Scissors;
  return (
    <div className="board h-full overflow-y-auto p-6">
      <h1 className="flex items-center gap-2.5 text-[28px] leading-tight font-semibold">
        <Head size={22} className="text-muted" aria-hidden="true" /> {printOnly ? "Piezas para imprimir" : "Lista de cortes"}
      </h1>
      <p className="mt-1 max-w-xl text-muted">
        {printOnly ? "Medidas finales de cada pieza. Los STL ya vienen acostados." : "Medidas finales de cada pieza. En una ferretería pueden cortar las planchas con esta lista."}
      </p>

      <div className="mt-5 overflow-x-auto rounded-3xl bg-raised p-2 shadow-float">
        <table className="selectable w-full text-left tabular-nums">
          <thead className="text-muted">
            <tr>
              {["Pieza", "Cantidad", "Qué es", "Largo", "Ancho", "Grosor", "Material"].map((h) => (
                <th key={h} className="px-3 py-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {plan.cuts.map((c) => (
              <tr key={c.label} onClick={() => useStore.getState().select(c.parts[0])} className={`cursor-pointer border-t border-line hover:bg-active ${c.parts.includes(selected ?? "") ? "bg-accent-soft" : ""}`}>
                <td className="px-3 py-2 font-display text-[16px] font-semibold">{c.label}</td>
                <td className="px-3 py-2">{c.quantity}</td>
                <td className="px-3 py-2">{c.name}</td>
                <td className="px-3 py-2">{mm(c.length_mm)} mm</td>
                <td className="px-3 py-2">{mm(c.width_mm)} mm</td>
                <td className="px-3 py-2">{mm(c.thickness_mm)} mm</td>
                <td className="px-3 py-2 text-muted">
                  <Material id={c.material} name={c.material_name} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {plan.stock
        .filter((s) => s.pieces.length)
        .map((stock) => (
          <section key={stock.material} className="mt-7">
            <h2 className="flex items-center gap-2 text-[17px] font-semibold">
              <Package size={18} className="text-muted" aria-hidden="true" /> {stock.name}
            </h2>
            <p className="text-muted">Compra {stock.pieces.length}. Tus piezas usan el {stock.used_percent}%. La distribución funciona, aunque no es la que menos desperdicia.</p>
            <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(360px,1fr))] gap-4">
              {stock.pieces.map((_, i) => (
                <Sheet key={i} stock={stock} index={i} />
              ))}
            </div>
          </section>
        ))}
      {plan.stock.some((s) => s.too_big.length) && (
        <p className="mt-4 flex items-center gap-2 text-danger">
          <TriangleAlert size={16} aria-hidden="true" /> Algunas piezas son más grandes que el material del que se cortan.
        </p>
      )}
    </div>
  );
}
