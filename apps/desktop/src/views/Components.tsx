import { Search } from "lucide-react";
import { useState } from "react";
import { useStore } from "../lib/store";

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
  motor_driver: "driver de motor",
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

const verifications = { unverified: "sin verificar", datasheet_checked: "revisada con la hoja de datos", physically_measured: "medida en físico" };

export function Components() {
  const catalog = useStore((s) => s.catalog);
  const [query, setQuery] = useState("");
  const list = Object.values(catalog).filter((c) => `${c.name} ${c.category} ${c.description}`.toLowerCase().includes(query.toLowerCase()));
  return (
    <div className="flex h-full flex-col">
      <label className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <Search size={14} className="text-muted" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar en el catálogo" data-bare className="selectable flex-1 bg-transparent outline-none placeholder:text-faint" />
        <span className="text-faint">{list.length} {list.length === 1 ? "componente" : "componentes"}</span>
      </label>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {list.map((c) => (
          <details key={c.id} className="border-b border-line px-4 py-2.5">
            <summary className="flex cursor-pointer list-none items-center gap-3">
              <span className="w-72 shrink-0 truncate font-medium">{c.name}</span>
              <span className="w-32 shrink-0 text-muted">{categories[c.category] ?? c.category.replace(/_/g, " ")}</span>
              <span className="flex-1 text-muted tabular-nums">{c.dimensions_mm.join(" × ")} mm</span>
              <span className={c.verification === "unverified" ? "text-warn" : "text-ok"}>{verifications[c.verification]}</span>
            </summary>
            <div className="selectable mt-2 max-w-3xl space-y-1.5 text-muted">
              <p>{c.description}</p>
              {c.pins.length > 0 && <p>Pines: {c.pins.map((p) => p.name).join(", ")}</p>}
              {c.references.map((r) => (
                <p key={r} className="break-all">
                  Referencia para verificar: {r}
                </p>
              ))}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
