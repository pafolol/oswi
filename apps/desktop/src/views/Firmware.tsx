import Editor, { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor/editor/editor.api";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import "monaco-editor/languages/definitions/cpp/register";
import "monaco-editor/languages/definitions/markdown/register";
import { Check, CircleDashed, Code2, Hammer, X } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { Board } from "../components/Board";
import { Presence } from "../components/Presence";
import { EmptyState } from "../components/kit";
import { Button, Segmented } from "../components/ui";
import { useStore } from "../lib/store";
import type { CompileReport } from "../lib/types";

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });

const language = (path: string) => (/\.(ino|c|cc|cpp|h|hpp)$/.test(path) ? "cpp" : path.endsWith(".md") ? "markdown" : "plaintext");
const boards: Record<string, string> = { "arduino:avr:uno": "Arduino Uno", "esp32:esp32:esp32": "ESP32" };
const share = (used: number | null, max: number | null) => (used !== null && max ? Math.min(1, used / max) : null);

function Meter({ label, value }: { label: string; value: number }) {
  return (
    <div className="w-32">
      <div className="flex justify-between text-[12px] text-muted">
        <span>{label}</span>
        <span className="tabular-nums">{Math.max(1, Math.round(value * 100))}%</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-active">
        <motion.div className="h-full rounded-full bg-accent" initial={{ width: 0 }} animate={{ width: `${value * 100}%` }} transition={{ duration: 0.8, ease: "easeOut" }} />
      </div>
    </div>
  );
}

function useLastBuild(): { report: CompileReport; stale: boolean } | null {
  const events = useStore((s) => s.snapshot!.events);
  const last = events.findLast((e) => e.payload.type === "FirmwareCompiled");
  if (!last || last.payload.type !== "FirmwareCompiled") return null;
  const stale = last.payload.report.outdated || events.some((e) => e.seq > last.seq && e.payload.type === "FirmwareUpdated");
  return { report: last.payload.report, stale };
}

function BuildStatus() {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const running = useStore((s) => s.snapshot!.running);
  const build = useLastBuild();
  const [compiling, setCompiling] = useState(false);
  const compile = async () => {
    setCompiling(true);
    await useStore.getState().run("firmware.compile", { id: projectId });
    await useStore.getState().refresh();
    setCompiling(false);
  };

  const state = compiling ? "compiling" : !build ? "never" : build.stale ? "stale" : build.report.ok ? "ok" : "failed";
  const board = build ? (boards[build.report.fqbn] ?? build.report.fqbn) : "";
  const title = {
    compiling: "Compilando tu programa…",
    never: "Aún no se compila",
    stale: "El código cambió desde la última compilación",
    ok: `Compila para ${board}`,
    failed: `Todavía no compila para ${board}`,
  }[state];
  const detail = {
    compiling: "La primera vez con una placa puede tardar unos minutos.",
    never: "Compílalo para encontrar errores antes de cargarlo a la placa.",
    stale: "Compila de nuevo para revisar la versión nueva.",
    ok: "Todavía no se ha probado en una placa de verdad.",
    failed: "Pídele a tu equipo que corrija los errores de abajo.",
  }[state];
  const tone = { compiling: "var(--accent)", never: "var(--faint)", stale: "var(--warn)", ok: "var(--ok)", failed: "var(--danger)" }[state];
  const Icon = { compiling: Hammer, never: CircleDashed, stale: CircleDashed, ok: Check, failed: X }[state];
  const flash = build?.report.ok ? share(build.report.flash_used, build.report.flash_max) : null;
  const ram = build?.report.ok ? share(build.report.ram_used, build.report.ram_max) : null;

  return (
    <section className="rounded-3xl bg-raised p-4 shadow-float">
      <div className="flex flex-wrap items-center gap-4">
        <motion.span
          key={state}
          initial={{ scale: 0.4 }}
          animate={compiling ? { scale: 1, rotate: [0, -28, 0] } : { scale: 1, rotate: 0 }}
          transition={compiling ? { rotate: { repeat: Infinity, duration: 0.8 } } : { type: "spring", bounce: 0.5 }}
          className="grid size-11 shrink-0 place-items-center rounded-full text-white"
          style={{ background: tone }}
        >
          <Icon size={22} strokeWidth={2.4} />
        </motion.span>
        <div className="min-w-40 flex-1">
          <h2 className="text-[16px] font-semibold">{title}</h2>
          <p className="text-muted">{detail}</p>
        </div>
        {!compiling && flash !== null && <Meter label="Espacio del programa" value={flash} />}
        {!compiling && ram !== null && <Meter label="Memoria" value={ram} />}
        <Button variant="primary" className="!h-9 !px-4" disabled={compiling || running} onClick={() => void compile()}>
          <Hammer size={14} aria-hidden="true" /> Compilar
        </Button>
      </div>
      {state === "failed" && <pre className="selectable mt-3 max-h-40 overflow-auto rounded-xl bg-active p-3 font-mono text-[12px] whitespace-pre-wrap">{build!.report.diagnostics}</pre>}
    </section>
  );
}

export default function Firmware() {
  const files = useStore((s) => s.snapshot!.graph.firmware);
  const theme = useStore((s) => s.theme);
  const [path, setPath] = useState<string | null>(null);
  const file = files.find((f) => f.path === path) ?? files.find((f) => f.path.endsWith(".ino")) ?? files[0];

  if (!file)
    return (
      <div className="board relative h-full">
        <div className="h-full [&>div]:h-full"><EmptyState icon={Code2} title="Aún no hay programa">Aparece aquí cuando tu equipo lo escriba.</EmptyState></div>
        <Presence />
      </div>
    );

  return (
    <div className="board flex h-full flex-col gap-3 p-3">
      <BuildStatus />
      <Board />
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl bg-raised shadow-float">
        <div className="overflow-x-auto p-2">
          <Segmented<string> value={file.path} onChange={setPath} options={files.map((f) => ({ id: f.path, label: f.path.split("/").at(-1) }))} />
        </div>
        <div className="selectable min-h-0 flex-1">
          <Editor
            path={file.path}
            value={file.content}
            language={language(file.path)}
            theme={theme === "dark" ? "vs-dark" : "vs"}
            options={{ readOnly: true, minimap: { enabled: false }, fontSize: 12.5, scrollBeyondLastLine: false, automaticLayout: true, padding: { top: 10 } }}
          />
        </div>
      </section>
    </div>
  );
}
