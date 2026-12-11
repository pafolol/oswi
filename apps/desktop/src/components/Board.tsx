import { AlertTriangle, Check, LoaderCircle, RefreshCw, Upload, Usb } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useStore } from "../lib/store";
import { rpc } from "../lib/transport";
import { Button } from "./ui";

interface Device {
  fqbn: string;
  hash: string;
  ports: { address: string; name: string }[];
}

const boards: Record<string, string> = { "arduino:avr:uno": "Arduino Uno", "esp32:esp32:esp32": "ESP32" };
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Messages({ projectId, port, onClose }: { projectId: string; port: string; onClose: () => void }) {
  const [lines, setLines] = useState<[number, string][]>([]);
  const [open, setOpen] = useState(true);
  const [error, setError] = useState("");
  const box = useRef<HTMLPreElement>(null);

  useEffect(() => {
    let stopped = false;
    let last = 0;
    let timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      const found = await rpc<{ open: boolean; lines: [number, string][] }>("serial.read", { after: last });
      if (stopped) return;
      if (found.lines.length) {
        last = found.lines[found.lines.length - 1][0];
        setLines((old) => [...old, ...found.lines].slice(-200));
      }
      setOpen(found.open);
      if (found.open) timer = setTimeout(() => void read(), 600);
    };
    const started = rpc("serial.start", { id: projectId, port });
    started.then(read).catch((e) => !stopped && setError(message(e)));
    return () => {
      stopped = true;
      clearTimeout(timer);
      void started.catch(() => {}).then(() => rpc("serial.stop"));
    };
  }, [projectId, port]);

  useEffect(() => {
    box.current?.scrollTo(0, box.current.scrollHeight);
  }, [lines]);

  return (
    <div>
      <div className="flex items-center justify-between">
        <p className="font-semibold">Lo que dice tu placa</p>
        <Button onClick={onClose}>Dejar de escuchar</Button>
      </div>
      {error ? (
        <p className="selectable text-danger">{error}</p>
      ) : (
        <pre ref={box} className="selectable mt-1 h-36 overflow-auto rounded-xl bg-active p-3 font-mono text-[11.5px] whitespace-pre-wrap">
          {lines.length ? lines.map(([n, text]) => <div key={n}>{text}</div>) : open ? "Escuchando. Si no aparece nada, presiona el botón de reinicio de la placa." : "Se cerró la conexión."}
        </pre>
      )}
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
  useEffect(() => {
    if (!port) setListening(false);
  }, [port]);

  const upload = async () => {
    if (!confirmed) return;
    setListening(false);
    setState("uploading");
    setError("");
    try {
      await rpc("device.upload", { id: projectId, ...confirmed });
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
              disabled={!port || running || state === "uploading"}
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
      {listening && port && <Messages projectId={projectId} port={port} onClose={() => setListening(false)} />}
    </section>
  );
}
