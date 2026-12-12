import { Eraser, Pause, Play, Save, Send, Square } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { type Readings, type SerialLine, addReadings, onSerial } from "../lib/serial";
import { rpc } from "../lib/transport";
import { Button } from "./ui";

const KEEP = 500;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Sparkline({ values }: { values: number[] }) {
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const points = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 100},${14 - ((v - min) / span) * 12}`).join(" ");
  return (
    <svg viewBox="0 0 100 16" className="h-4 w-24" preserveAspectRatio="none" aria-hidden>
      <polyline points={points} fill="none" stroke="var(--accent)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function SerialMonitor({ projectId, port, bauds, defaultBaud, onClose }: { projectId: string; port: string; bauds: number[]; defaultBaud: number; onClose: () => void }) {
  const [baud, setBaud] = useState(defaultBaud);
  const [open, setOpen] = useState(true);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [paused, setPaused] = useState(false);
  const [text, setText] = useState("");
  const [, redraw] = useState(0);
  const lines = useRef<SerialLine[]>([]);
  const readings = useRef<Readings>(new Map());
  const last = useRef(0);
  const pausedRef = useRef(false);
  const box = useRef<HTMLPreElement>(null);

  pausedRef.current = paused;

  useEffect(() => {
    let stopped = false;
    let pushed = false;
    let timer: ReturnType<typeof setTimeout>;
    lines.current = [];
    readings.current = new Map();
    last.current = 0;
    setOpen(true);
    setError("");

    const take = (found: SerialLine[]) => {
      const fresh = found.filter(([n]) => n > last.current);
      if (!fresh.length) return;
      last.current = fresh[fresh.length - 1][0];
      lines.current = [...lines.current, ...fresh].slice(-KEEP);
      fresh.forEach(([, line]) => addReadings(readings.current, line));
      if (!pausedRef.current) redraw((n) => n + 1);
    };
    const stopListening = onSerial((incoming, found) => {
      if (incoming !== port) return;
      pushed = true;
      take(found);
    });
    // Fallback: if nothing is being pushed, ask for new lines; once pushes arrive, only check now and then.
    const poll = async () => {
      try {
        const found = await rpc<{ open: boolean; lines: SerialLine[] }>("serial.read", { after: last.current });
        if (stopped) return;
        take(found.lines);
        setOpen(found.open);
        if (found.open) timer = setTimeout(() => void poll(), pushed ? 4000 : 600);
      } catch (e) {
        if (!stopped) setError(message(e));
      }
    };
    const started = rpc("serial.start", { id: projectId, port, baud });
    started.then(poll).catch((e) => !stopped && setError(message(e)));
    return () => {
      stopped = true;
      stopListening();
      clearTimeout(timer);
      void started.catch(() => {}).then(() => rpc("serial.stop"));
    };
  }, [projectId, port, baud]);

  useEffect(() => {
    if (!paused) box.current?.scrollTo(0, box.current.scrollHeight);
  });

  const send = async () => {
    const line = text;
    if (!line.trim()) return;
    setText("");
    try {
      await rpc("serial.send", { text: line });
    } catch (e) {
      setError(message(e));
    }
  };
  const save = async () => {
    try {
      const result = await rpc<{ path: string }>("serial.save", { id: projectId, text: lines.current.map((l) => l[1]).join("\n") });
      setSaved(result.path);
    } catch (e) {
      setError(message(e));
    }
  };
  const clear = () => {
    lines.current = [];
    readings.current = new Map();
    redraw((n) => n + 1);
  };

  const table = useMemo(() => [...readings.current.entries()], [lines.current]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">Lo que dice tu placa</p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-muted">
            Velocidad
            <select aria-label="Velocidad en baudios" value={baud} onChange={(e) => setBaud(Number(e.target.value))} className="h-8 rounded-full bg-active px-2 tabular-nums">
              {bauds.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>
          <Button variant="secondary" onClick={() => setPaused(!paused)}>
            {paused ? <Play size={14} /> : <Pause size={14} />} {paused ? "Seguir" : "Pausar"}
          </Button>
          <Button variant="secondary" onClick={clear}>
            <Eraser size={14} /> Limpiar
          </Button>
          <Button variant="secondary" onClick={() => void save()}>
            <Save size={14} /> Guardar
          </Button>
          <Button onClick={onClose}><Square size={12} fill="currentColor" aria-hidden="true" /> Dejar de escuchar</Button>
        </div>
      </div>
      {error ? (
        <p className="selectable text-danger">{error}</p>
      ) : (
        <div className="flex flex-wrap gap-3">
          <pre ref={box} className="selectable h-36 min-w-64 flex-1 overflow-auto rounded-xl bg-active p-3 font-mono text-[12px] whitespace-pre-wrap">
            {lines.current.length
              ? lines.current.map(([n, line]) => <div key={n}>{line}</div>)
              : open
                ? "Escuchando. Si no aparece nada, revisa la velocidad o presiona el botón de reinicio de la placa."
                : "Se cerró la conexión."}
          </pre>
          {table.length > 0 && (
            <table className="h-fit rounded-xl bg-active text-[12px]" aria-label="Lecturas">
              <tbody>
                {table.map(([name, values]) => (
                  <tr key={name}>
                    <td className="px-3 py-1 text-muted">{name}</td>
                    <td className="px-2 py-1 text-right font-mono tabular-nums">{values[values.length - 1]}</td>
                    <td className="py-1 pr-3">
                      <Sparkline values={values} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input aria-label="Enviar a la placa" value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder="Escribe una línea para la placa" className="h-9 min-w-0 flex-1 rounded-full bg-active px-4" />
        <Button variant="secondary" type="submit" disabled={!text.trim() || !open}>
          <Send size={14} /> Enviar
        </Button>
      </form>
      {saved && <p className="selectable text-muted">Guardado en {saved}</p>}
    </div>
  );
}
