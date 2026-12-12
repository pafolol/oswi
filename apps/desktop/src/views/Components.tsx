import { Box, Cable, Cpu, ExternalLink, Ruler, Search, SearchX } from "lucide-react";
import { partFamily, verificationIcon } from "../components/icons";
import { EmptyState } from "../components/kit";
import { useState } from "react";
import { Segmented } from "../components/ui";
import { useStore } from "../lib/store";

const pictures = import.meta.glob<string>("../../../../assets/library/*.jpg", { query: "?url", import: "default", eager: true });
const infos = import.meta.glob<{ key: string; name: string; size: number[] }>("../../../../assets/library/*.json", { import: "default", eager: true });
const models = Object.entries(infos)
  .map(([path, info]) => ({ ...info, picture: pictures[path.replace(/json$/, "jpg")] }))
  .sort((a, b) => a.name.localeCompare(b.name, "es"));

/** The catalog descriptions also tell the modeller how to build each thing; only the thing's name is shown. */
const shortName = (name: string) => name.split(/[,:]| con | de pie| de frente| abierta| enrollada| acostad| mirando| color | en PCB/)[0];

function Models({ query }: { query: string }) {
  const found = models.filter((m) => m.name.toLowerCase().includes(query));
  return (
    <div className="board min-h-0 flex-1 overflow-y-auto p-5">
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-4">
        {found.map((m) => (
          <li key={m.key} className="overflow-hidden rounded-3xl bg-raised shadow-float">
            <img src={m.picture} alt="" loading="lazy" className="aspect-square w-full object-cover" />
            <div className="selectable px-4 py-3">
              <p className="leading-snug font-medium">{shortName(m.name)}</p>
              <p className="mt-0.5 flex items-center gap-1 text-[12px] text-muted tabular-nums"><Ruler size={14} aria-hidden="true" /> {m.size.map((v) => Math.round(v)).join(" × ")} mm</p>
            </div>
          </li>
        ))}
      </ul>
      {found.length === 0 && <EmptyState icon={SearchX} title="No hay un modelo con ese nombre">Si hace falta, tu equipo lo modela al momento. Prueba otra palabra.</EmptyState>}
    </div>
  );
}

const categories: Record<string, string> = {
  actuator: "actuador",
  audio_sensor: "sensor de audio",
  caster: "rueda loca",
  connector: "conector",
  diode: "diodo",
  display: "pantalla",
  distance_sensor: "sensor de distancia",
  environment_sensor: "sensor ambiental",
  gas_sensor: "sensor de gas",
  gnss_receiver: "receptor GPS",
  light_sensor: "sensor de luz",
  load_cell_interface: "celda de carga",
  mechanical: "mecánica",
  microcontroller: "microcontrolador",
  moisture_sensor: "sensor de humedad",
  motion_sensor: "sensor de movimiento",
  motor_driver: "controlador de motor",
  power_source: "fuente de energía",
  prototyping: "prototipado",
  reflectance_sensor: "sensor de reflexión",
  regulator: "regulador",
  resistor: "resistencia",
  rfid_reader: "lector RFID",
  switch: "interruptor",
  temperature_sensor: "sensor de temperatura",
  wheel: "rueda",
};

const verifications = { unverified: "sin verificar", datasheet_checked: "según hoja de datos", physically_measured: "medida en físico" };

export function Components() {
  const catalog = useStore((s) => s.catalog);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState<"models" | "parts">("models");
  const list = Object.values(catalog).filter((c) => `${c.name} ${c.category} ${c.description}`.toLowerCase().includes(query.toLowerCase()));
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <Search size={16} className="text-muted" aria-hidden="true" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar en el catálogo" aria-label="Buscar en el catálogo" data-bare className="selectable min-w-40 flex-1 bg-transparent outline-none placeholder:text-faint" />
        <span onClick={(e) => e.preventDefault()}>
          <Segmented<"models" | "parts">
            value={shown}
            onChange={setShown}
            options={[
              { id: "models", label: <span className="inline-flex items-center gap-1.5"><Box size={14} aria-hidden="true" />Modelos 3D ({models.length})</span> },
              { id: "parts", label: <span className="inline-flex items-center gap-1.5"><Cpu size={14} aria-hidden="true" />Electrónica ({list.length})</span> },
            ]}
          />
        </span>
      </div>
      {shown === "models" && <Models query={query.toLowerCase()} />}
      <div className={shown === "parts" ? "min-h-0 flex-1 overflow-y-auto" : "hidden"}>
        {shown === "parts" && list.length === 0 && <EmptyState icon={SearchX} title="No hay piezas con ese nombre">Prueba otra palabra.</EmptyState>}
        {list.map((c) => {
          const Family = partFamily(c.category);
          const Check = verificationIcon[c.verification];
          return (
          <details key={c.id} className="border-b border-line px-4 py-2.5 hover:bg-hover">
            <summary className="flex cursor-pointer list-none items-center gap-3 rounded-lg">
              <span className="w-56 shrink-0 truncate font-medium lg:w-72" title={c.name}>{c.name}</span>
              <span className="flex w-44 shrink-0 items-center gap-1.5 text-muted"><Family size={16} className="shrink-0" aria-hidden="true" />{categories[c.category] ?? c.category.replace(/_/g, " ")}</span>
              <span className="flex-1 text-muted tabular-nums">{c.dimensions_mm.map((v) => Math.round(v * 10) / 10).join(" × ")} mm</span>
              <span className={`flex items-center gap-1.5 ${c.verification === "unverified" ? "text-warn" : "text-ok"}`} title={c.unverified_fields?.length ? `Sin confirmar: ${c.unverified_fields.join("; ")}` : undefined}>
                <Check size={16} aria-hidden="true" />{verifications[c.verification]}
              </span>
            </summary>
            <div className="selectable mt-2 max-w-3xl space-y-1.5 text-muted">
              <p>{c.description}</p>
              {c.pins.length > 0 && <p className="flex items-start gap-1.5"><Cable size={16} className="mt-0.5 shrink-0" aria-hidden="true" />Pines: {c.pins.map((p) => p.name).join(", ")}</p>}
              {c.references.map((r) => (
                <p key={r} className="flex items-start gap-1.5 break-all">
                  <ExternalLink size={16} className="mt-0.5 shrink-0" aria-hidden="true" />Fuente: {r}
                </p>
              ))}
            </div>
          </details>
          );
        })}
      </div>
    </div>
  );
}
