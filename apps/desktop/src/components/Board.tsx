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
        <p className="font-semibold">What your board is saying</p>
        <Button onClick={onClose}>Stop listening</Button>
      </div>
      {error ? (
        <p className="selectable text-danger">{error}</p>
      ) : (
        <pre ref={box} className="selectable mt-1 h-36 overflow-auto rounded-xl bg-active p-3 font-mono text-[11.5px] whitespace-pre-wrap">
          {lines.length ? lines.map(([n, text]) => <div key={n}>{text}</div>) : open ? "Listening. Press the reset button on the board if nothing appears." : "The connection closed."}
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
  const board = device ? (boards[device.fqbn] ?? "board") : "board";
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
            {state === "uploading" ? `Putting the program on your ${board}…` : state === "done" ? "It’s on your board and running" : none ? `Plug your ${board} in with a USB cable` : `Put the program on your ${board}`}
          </h2>
          <p className="text-muted">
            {state === "uploading"
              ? "Don’t unplug it. This can take a few minutes the first time."
              : none
                ? "It shows up here by itself. Use a cable that carries data, not only power."
                : "Nothing is sent until you say yes."}
          </p>
        </div>
        {device && device.ports.length > 1 && (
          <select aria-label="Which board" value={port} onChange={(e) => setChosen(e.target.value)} className="h-9 rounded-full bg-active px-3">
            <option value="">Choose a port</option>
            {device.ports.map((p) => (
              <option key={p.address} value={p.address}>
                {p.name} ({p.address.replace("/dev/cu.", "")})
              </option>
            ))}
          </select>
        )}
        {none ? (
          <Button variant="secondary" onClick={() => void look()}>
            <RefreshCw size={14} /> Look again
          </Button>
        ) : (
          <>
            <Button variant="secondary" disabled={!port || state === "uploading"} onClick={() => setListening(!listening)}>
              {listening ? "Stop listening" : "Listen"}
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
              <Upload size={15} /> Upload
            </Button>
          </>
        )}
      </div>

      {battery && state !== "done" && (
        <p className="flex gap-2 text-muted">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warn" />
          Take the batteries out before you plug in the USB cable, so two power supplies never feed the board at once.
        </p>
      )}

      {state === "confirm" && confirmed && (
        <div role="alertdialog" aria-label="Confirm upload" className="rounded-2xl p-3 ring-2 ring-warn">
          <p className="flex gap-2">
            <AlertTriangle size={17} className="mt-0.5 shrink-0 text-warn" />
            <span>
              This replaces whatever is on the {board} at <b>{confirmed.port.replace("/dev/cu.", "")}</b> with this project’s program. It starts straight away, so anything connected to it, like a motor or a pump, may switch on.
            </span>
          </p>
          <div className="mt-2 flex justify-end gap-2">
            <Button onClick={() => setState("idle")}>Cancel</Button>
            <Button variant="primary" onClick={() => void upload()}>
              Yes, upload it
            </Button>
          </div>
        </div>
      )}
      {error && <p className="selectable text-danger">{error}</p>}
      {listening && port && <Messages projectId={projectId} port={port} onClose={() => setListening(false)} />}
    </section>
  );
}
