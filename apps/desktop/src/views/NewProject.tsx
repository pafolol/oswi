import { ArrowRight, ArrowUp, Link2, Loader2 } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useEffect, useId, useState } from "react";
import { Pet } from "../components/Pet";
import { Button, RoleMark, Segmented } from "../components/ui";
import { fetchDesign } from "../lib/share";
import { rpc } from "../lib/transport";
import { useStore } from "../lib/store";
import type { Mode, Project, ProviderKind, SharedDesign } from "../lib/types";

const examples = Object.entries(import.meta.glob<SharedDesign>("../../../../examples/*.json", { eager: true, import: "default" }))
  .sort(([a], [b]) => a.localeCompare(b));

type ProjectOptions = { mode: Mode; provider: ProviderKind; model: string };

async function importProject(design: SharedDesign, { mode, provider, model }: ProjectOptions) {
  const project = await rpc<Project>("projects.import", { design, mode, provider, model: model || null });
  const store = useStore.getState();
  await store.refreshProjects();
  await store.open(project.id);
}

const models: Record<ProviderKind, { id: string; label: string }[]> = {
  claude_code: [
    { id: "", label: "Modelo predeterminado" },
    { id: "sonnet", label: "Sonnet" },
    { id: "opus", label: "Opus" },
    { id: "haiku", label: "Haiku" },
  ],
  codex: [{ id: "", label: "Modelo predeterminado" }],
};

function OpenExamples(options: ProjectOptions) {
  const heading = useId();
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = async (path: string, design: SharedDesign) => {
    if (opening) return;
    setOpening(path);
    setError(null);
    try {
      await importProject(design, options);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOpening(null);
    }
  };

  return (
    <section aria-labelledby={heading} className="mt-8 text-left">
      <h2 id={heading} className="mb-3 text-[17px] font-semibold">Ejemplos</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {examples.map(([path, design]) => (
          <li key={path}>
            <Button
              variant="secondary"
              className="!h-full min-h-20 w-full !justify-between !gap-3 !rounded-2xl !bg-raised !px-4 !py-3 text-left !whitespace-normal shadow-float"
              disabled={opening !== null}
              aria-busy={opening === path}
              onClick={() => void open(path, design)}
            >
              <span className="min-w-0">
                <span className="block font-semibold">{design.name}</span>
                <span className="mt-0.5 block text-[13px] font-normal text-muted">{design.prompt}</span>
              </span>
              {opening === path
                ? <Loader2 size={16} aria-hidden="true" className="shrink-0 text-muted animate-spin motion-reduce:animate-none" />
                : <ArrowRight size={16} aria-hidden="true" className="shrink-0 text-muted" />}
            </Button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="selectable mt-2 text-[13px] text-danger">{error}</p>}
    </section>
  );
}

function OpenSharedLink(options: ProjectOptions) {
  const fieldId = useId();
  const errorId = useId();
  const [link, setLink] = useState("");
  const [design, setDesign] = useState<SharedDesign | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"opening" | "importing" | null>(null);

  const change = (value: string) => {
    setLink(value);
    setDesign(null);
    setError(null);
  };

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  const open = async () => {
    if (!link.trim() || busy) return;
    setBusy("opening");
    setError(null);
    try {
      setDesign(await fetchDesign(link));
    } catch (e) {
      setDesign(null);
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const importDesign = async () => {
    if (!design || busy) return;
    setBusy("importing");
    setError(null);
    try {
      await importProject(design, options);
    } catch (e) {
      fail(e);
      setBusy(null);
    }
  };

  const parts = design?.graph.parts.length ?? 0;
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void (design ? importDesign() : open());
      }}
      className="mx-auto mt-10 max-w-md border-t border-line pt-6 text-left"
    >
      <label htmlFor={fieldId} className="flex items-center gap-1.5 font-medium">
        <Link2 size={14} className="text-muted" /> Abrir link compartido
      </label>
      <div className="mt-2 flex items-center gap-2">
        <input
          id={fieldId}
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={link}
          onChange={(e) => change(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          placeholder="https://oswi.pafodev.com/p/…"
          className="selectable h-9 min-w-0 flex-1 rounded-full bg-raised px-4 text-[13px] shadow-float placeholder:text-faint"
        />
        {!design && (
          <Button type="submit" variant="secondary" className="!h-9 !bg-raised shadow-float" disabled={!link.trim() || busy !== null}>
            {busy === "opening" && <Loader2 size={14} className="animate-spin motion-reduce:animate-none" />}
            Abrir
          </Button>
        )}
      </div>
      {error && (
        <p id={errorId} role="alert" className="selectable mt-2 text-[13px] text-danger">
          {error}
        </p>
      )}
      {design && (
        <div className="mt-3 flex items-center gap-3 rounded-2xl bg-raised p-3 shadow-float">
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold" title={design.name}>
              {design.name}
            </p>
            <p className="text-[13px] text-muted">{parts === 1 ? "1 pieza" : `${parts} piezas`}</p>
          </div>
          <Button type="submit" variant="primary" disabled={busy !== null}>
            {busy === "importing" && <Loader2 size={14} className="animate-spin motion-reduce:animate-none" />}
            Importar
          </Button>
        </div>
      )}
    </form>
  );
}

// Timeline of the stack-and-fall toy lives in styles.css (.quartet); this is when everyone has landed.
const LANDED_MS = 4600;
const HAPPY_MS = 2000;

/** The material pets travel together: they stack into a tower, topple over and end up in a pile. Press to replay. */
function WorkshopQuartet() {
  const reduced = useReducedMotion();
  const [round, setRound] = useState(0);
  const [happy, setHappy] = useState(false);

  useEffect(() => {
    setHappy(false);
    if (reduced && round === 0) return;
    const delay = reduced ? 0 : LANDED_MS;
    const on = setTimeout(() => setHappy(true), delay);
    const off = setTimeout(() => setHappy(false), delay + HAPPY_MS);
    return () => {
      clearTimeout(on);
      clearTimeout(off);
    };
  }, [round, reduced]);

  const mood = happy ? "happy" : "idle";
  return (
    <button
      type="button"
      aria-label="El cuarteto del taller: Carpintería, Herrería, Textil y Plástico"
      title="Toca para que jueguen otra vez"
      onClick={() => setRound((n) => n + 1)}
      className="quartet cursor-pointer appearance-none bg-transparent p-0"
    >
      {/* Remounted on every press so the CSS animations start over. */}
      <span key={round} className="contents">
        <span className="q-pos q-wood">
          <span className="q-spin"><Pet role="woodworking" size={42} mood={mood} /></span>
        </span>
        <span className="q-pos q-textile">
          <span className="q-spin"><Pet role="textile" size={42} mood={mood} /></span>
        </span>
        <span className="q-pos q-metal">
          <span className="q-spin"><Pet role="metalworking" size={39} mood={mood} /></span>
        </span>
        <span className="q-pos q-plastic">
          <span className="q-spin"><Pet role="plastic" size={36} mood={mood} /></span>
        </span>
      </span>
    </button>
  );
}

export function NewProject() {
  const system = useStore((s) => s.system);
  const [prompt, setPrompt] = useState("");
  const [mode, setMode] = useState<Mode>("collaborative");
  const [provider, setProvider] = useState<ProviderKind>("claude_code");
  const [model, setModel] = useState("sonnet");
  const [busy, setBusy] = useState(false);
  const status = system?.providers.find((p) => p.harness === provider);
  const ready = prompt.trim().length > 0 && status?.authenticated && !busy;

  const create = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      const project = await rpc<Project>("projects.create", { prompt, mode, provider, model: model || null });
      await useStore.getState().refreshProjects();
      await useStore.getState().open(project.id);
    } catch (error) {
      useStore.setState({ error: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col px-3 pb-3">
      <div className="studio min-h-0 flex-1 overflow-y-auto rounded-3xl shadow-float">
        <div className="mx-auto w-full max-w-3xl px-8 pt-[9vh] pb-12 text-center">
          <div className="flex items-end justify-center -space-x-1.5">
            {(["chief", "mechanical", "electronics", "firmware", "quality"] as const).map((role) => (
              <RoleMark key={role} role={role} size={40} />
            ))}
            <WorkshopQuartet />
          </div>
          <h1 className="mt-5 text-[40px] leading-[1.1] font-bold tracking-[-0.02em]">¿Qué quieres hacer?</h1>
          <p className="mx-auto mt-3 max-w-md text-[15px] text-muted">Un mueble, un gadget, una pieza impresa. Cuéntanos la idea y mira cómo tu equipo la diseña y luego te enseña a armarla.</p>

          <div className="mt-8 rounded-3xl bg-raised text-left shadow-float focus-within:ring-2 focus-within:ring-accent">
            <textarea
              autoFocus
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void create();
              }}
              rows={4}
              maxLength={8000}
              aria-label="Descripción del producto"
              placeholder="Un escritorio de madera de 140 cm de ancho con repisa para el monitor, por menos de $150…"
              data-bare
              className="selectable block w-full resize-none bg-transparent px-5 pt-4 text-[16px] leading-relaxed outline-none placeholder:text-faint"
            />
            <div className="flex flex-wrap items-center gap-2 px-3 pt-1 pb-3">
              <select
                aria-label="Proveedor del agente"
                value={provider}
                onChange={(e) => {
                  const next = e.target.value as ProviderKind;
                  setProvider(next);
                  setModel(next === "claude_code" ? "sonnet" : "");
                }}
                className="h-8 rounded-full bg-active px-3"
              >
                <option value="claude_code">Claude Code</option>
                <option value="codex">Codex</option>
              </select>
              <select aria-label="Modelo" value={model} onChange={(e) => setModel(e.target.value)} className="h-8 rounded-full bg-active px-3">
                {models[provider].map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              <Segmented<Mode>
                value={mode}
                onChange={setMode}
                options={[
                  { id: "collaborative", label: "Revisar el plan" },
                  { id: "autopilot", label: "Piloto automático" },
                ]}
              />
              <Button variant="primary" className="ml-auto" disabled={!ready} onClick={() => void create()}>
                Empezar a diseñar <ArrowUp size={14} />
              </Button>
            </div>
          </div>
          {status && !status.authenticated && <p className="mt-2 text-danger">{status.help}</p>}
          <p className="mt-3 text-[12.5px] text-muted">
            {mode === "autopilot"
              ? "Tu equipo ejecuta todo el plan sin parar, salvo para preguntarte algo que no dijiste, como el material. Solo puede cambiar este proyecto."
              : "Tú apruebas el plan antes de que alguien empiece."}
          </p>

          <OpenExamples mode={mode} provider={provider} model={model} />
          <OpenSharedLink mode={mode} provider={provider} model={model} />
        </div>
      </div>
    </div>
  );
}
