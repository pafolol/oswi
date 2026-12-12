import { AlertTriangle, Check, Download, LoaderCircle, RefreshCw, Upload, Usb } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useStore } from "../lib/store";
import { rpc } from "../lib/transport";
import { SerialMonitor } from "./SerialMonitor";
import { Button } from "./ui";

interface PortCheck {
  level: "match" | "warn" | "block";
  message: string;
}

interface CoreStatus {
  core: string;
  installed: boolean;
  commands: string[];
  sources: string[];
}

interface Device {
  fqbn: string;
  hash: string;
  ports: { address: string; name: string; check: PortCheck }[];
  core: CoreStatus | null;
  bauds: number[];
  baud: number;
}

const boards: Record<string, string> = { "arduino:avr:uno": "Arduino Uno", "esp32:esp32:esp32": "ESP32" };
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function CoreInstall({ core, projectId, onDone }: { core: CoreStatus; projectId: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const install = async () => {
    setBusy(true);
    setError("");
    try {
      await rpc("device.install_core", { id: projectId });
      onDone();
    } catch (e) {
      setError(message(e));
    }
    setBusy(false);
  };
  return (
    <div role="group" aria-label="Instalar el soporte de la placa" className="rounded-2xl p-3 ring-2 ring-warn">
      <p className="flex gap-2">
        <Download size={17} className="mt-0.5 shrink-0 text-warn" />
        <span>
          Falta el soporte para esta placa (<b>{core.core}</b>). Para compilar y cargar hay que descargarlo. No se instala nada hasta que lo apruebes.
        </span>
      </p>
      <p className="mt-2 text-muted">Se ejecutará exactamente esto:</p>
      <pre className="selectable overflow-auto rounded-xl bg-active p-2 font-mono text-[11.5px] whitespace-pre-wrap">{core.commands.join("\n")}</pre>
      <p className="mt-2 text-muted">Se descarga de estos índices de paquetes (cada uno indica de dónde baja los archivos):</p>
      <ul className="selectable list-disc pl-5 font-mono text-[11.5px]">
        {core.sources.map((u) => (
          <li key={u}>{u}</li>
        ))}
      </ul>
      <p className="mt-2 text-muted">Corre aparte, con acceso a internet pero sin poder escribir fuera de la carpeta de datos de Arduino.</p>
      {error && <p className="selectable mt-1 text-danger">{error}</p>}
      <div className="mt-2 flex justify-end">
        <Button variant="primary" disabled={busy} onClick={() => void install()}>
          {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />} {busy ? "Instalando…" : "Aprobar e instalar"}
        </Button>
      </div>
    </div>
  );
}

export function Board() {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const running = useStore((s) => s.snapshot!.running);
  const battery = useStore((s) => s.snapshot!.graph.parts.some((p) => p.catalog_id && s.catalog[p.catalog_id]?.category === "power_source"));
  const revision = useStore((s) => s.snapshot!.project.revision);
  const [device, setDevice] = useState<Device | null>(null);
  const [chosen, setChosen] = useState("");
  const [state, setState] = useState<"idle" | "confirm" | "uploading" | "done">("idle");
  const [confirmed, setConfirmed] = useState<{ port: string; hash: string } | null>(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");

  const look = useCallback(async () => {
    try {
      setDevice(await rpc<Device>("device.status", { id: projectId }));
    } catch (e) {
      setError(message(e));
    }
  }, [projectId]);

  useEffect(() => void look(), [look, revision]);

  const none = device !== null && device.ports.length === 0;
  useEffect(() => {
    if (!none) return;
    const timer = setInterval(() => void look(), 4000);
    return () => clearInterval(timer);
  }, [none, look]);

  const port = device?.ports.find((p) => p.address === chosen)?.address ?? (device?.ports.length === 1 ? device.ports[0].address : "");
  const board = device ? (boards[device.fqbn] ?? "tu placa") : "tu placa";
  const check = device?.ports.find((p) => p.address === port)?.check;
  const needsCore = device?.core !== null && device?.core !== undefined && !device.core.installed;
  useEffect(() => {
    if (!port) setListening(false);
  }, [port]);

  const upload = async () => {
    if (!confirmed) return;
    setListening(false);
    setState("uploading");
    setError("");
    try {
      // The server only flashes with a single-use token issued now, for this port and this exact program.
      const { token } = await rpc<{ token: string }>("device.confirm", { id: projectId, ...confirmed });
      await rpc("device.upload", { id: projectId, ...confirmed, token });
      setState("done");
    } catch (e) {
      setError(message(e));
      setState("idle");
      void look();
    }
  };

  return (
    <section className="space-y-3 rounded-3xl bg-raised p-4 text-[13.5px] shadow-float">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-active">
          {state === "uploading" ? <LoaderCircle size={21} className="animate-spin text-accent" /> : state === "done" ? <Check size={21} className="text-ok" /> : <Usb size={21} />}
        </span>
        <div className="min-w-40 flex-1">
          <h2 className="text-[16px] font-semibold">
            {state === "uploading" ? `Cargando el programa en ${board}…` : state === "done" ? "Ya está en la placa y funcionando" : none ? `Conecta ${board} con un cable USB` : `Carga el programa en ${board}`}
          </h2>
          <p className="text-muted">
            {state === "uploading"
              ? "No la desconectes. La primera vez puede tardar unos minutos."
              : none
                ? "Aparece aquí solita. Usa un cable que transmita datos, no solo energía."
                : "No se envía nada hasta que tú digas que sí."}
          </p>
        </div>
        {device && device.ports.length > 1 && (
          <select aria-label="Cuál placa" value={port} onChange={(e) => setChosen(e.target.value)} className="h-9 rounded-full bg-active px-3">
            <option value="">Elige un puerto</option>
            {device.ports.map((p) => (
              <option key={p.address} value={p.address}>
                {p.name} ({p.address.replace("/dev/cu.", "")})
              </option>
            ))}
          </select>
        )}
        {none ? (
          <Button variant="secondary" onClick={() => void look()}>
            <RefreshCw size={14} /> Buscar de nuevo
          </Button>
        ) : (
          <>
            <Button variant="secondary" disabled={!port || state === "uploading"} onClick={() => setListening(!listening)}>
              {listening ? "Dejar de escuchar" : "Escuchar"}
            </Button>
            <Button
              variant="primary"
              className="!h-9 !px-4"
              disabled={!port || running || state === "uploading" || check?.level === "block" || needsCore}
              onClick={() => {
                setConfirmed({ port, hash: device!.hash });
                setState("confirm");
              }}
            >
              <Upload size={15} /> Cargar
            </Button>
          </>
        )}
      </div>

      {battery && state !== "done" && (
        <p className="flex gap-2 text-muted">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warn" />
          Saca las baterías antes de conectar el cable USB, para que dos fuentes de energía nunca alimenten la placa al mismo tiempo.
        </p>
      )}

      {needsCore && device?.core && <CoreInstall core={device.core} projectId={projectId} onDone={() => void look()} />}

      {check && check.level !== "match" && (
        <p className="flex gap-2" role={check.level === "block" ? "alert" : undefined}>
          <AlertTriangle size={16} className={`mt-0.5 shrink-0 ${check.level === "block" ? "text-danger" : "text-warn"}`} />
          <span className={check.level === "block" ? "text-danger" : "text-muted"}>{check.message}</span>
        </p>
      )}

      {state === "confirm" && confirmed && (
        <div role="alertdialog" aria-label="Confirmar la carga" className="rounded-2xl p-3 ring-2 ring-warn">
          <p className="flex gap-2">
            <AlertTriangle size={17} className="mt-0.5 shrink-0 text-warn" />
            <span>
              Esto reemplaza lo que haya en {board}, en <b>{confirmed.port.replace("/dev/cu.", "")}</b>, con el programa de este proyecto. Arranca de inmediato, así que todo lo que esté conectado, como un motor o una bomba, podría encenderse.
            </span>
          </p>
          <div className="mt-2 flex justify-end gap-2">
            <Button onClick={() => setState("idle")}>Cancelar</Button>
            <Button variant="primary" onClick={() => void upload()}>
              Sí, cargarlo
            </Button>
          </div>
        </div>
      )}
      {error && <p className="selectable text-danger">{error}</p>}
      {listening && port && device && <SerialMonitor projectId={projectId} port={port} bauds={device.bauds} defaultBaud={device.baud} onClose={() => setListening(false)} />}
    </section>
  );
}
