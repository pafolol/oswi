import { AlertTriangle, BarChart3, Check, Cloud, Cpu, KeyRound, Laptop, Loader2, Save, Settings as SettingsIcon, Trash2, Users, Wrench, X, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Button, RoleMark, Segmented } from "../components/ui";
import {
  providerLabel,
  useAiStatus,
  type AiSettings,
  type AiStatus,
  type CloudProvider,
  type ConnectionResult,
  type RunStat,
  type RunStats,
} from "../lib/ai";
import { roles } from "../lib/roles";
import { rpc } from "../lib/transport";
import { useStore } from "../lib/store";
import type { RoleId } from "../lib/types";

const localModels = [
  { id: "sonnet", label: "Sonnet" },
  { id: "opus", label: "Opus" },
  { id: "haiku", label: "Haiku" },
];

const field = "h-9 rounded-xl bg-active px-3 outline-none focus:ring-2 focus:ring-accent";

function Section({ title, icon: Icon, hint, children }: { title: string; icon: LucideIcon; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-active/60 p-4">
      <h3 className="flex items-center gap-2 text-[15px] font-semibold"><Icon size={18} className="text-muted" aria-hidden="true" />{title}</h3>
      {hint && <p className="mt-0.5 mb-3 text-[12px] text-muted">{hint}</p>}
      {!hint && <div className="mb-3" />}
      {children}
    </section>
  );
}

function Banner({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-2xl bg-danger/10 p-3 text-danger">
      <AlertTriangle size={16} className="mt-0.5 shrink-0" />
      <span className="selectable">{children}</span>
    </div>
  );
}

function Dot({ ok }: { ok: boolean }) {
  return <span className={`size-2 shrink-0 rounded-full ${ok ? "bg-ok" : "bg-danger"}`} />;
}

function LocalPanel({ status, draft, set }: { status: AiStatus; draft: AiSettings; set: (s: AiSettings) => void }) {
  return (
    <Section icon={Wrench} title="Tus propias herramientas" hint="OSWI usa los programas que ya tienes instalados, con tu propia sesión. No se envía ninguna clave a OSWI.">
      <div className="grid gap-2">
        {status.local.map((p) => {
          const id = p.harness as "claude_code" | "codex";
          const chosen = draft.localProvider === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={chosen}
              onClick={() => set({ ...draft, localProvider: id })}
              className={`flex items-center gap-3 rounded-2xl p-3 text-left transition ${chosen ? "bg-accent-soft ring-2 ring-accent" : "bg-raised hover:brightness-95"}`}
            >
              <Dot ok={p.installed && p.authenticated} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">
                  {p.name} {p.version && <span className="font-normal text-muted tabular-nums">{p.version}</span>}
                </span>
                <span className="block text-[12px] text-muted">
                  {!p.installed ? "No está instalado en este equipo." : p.authenticated ? "Instalado, con sesión iniciada." : "Instalado, pero sin sesión iniciada."}
                  {p.help && !(p.installed && p.authenticated) ? ` ${p.help}` : ""}
                </span>
              </span>
              {chosen && <Check size={16} className="text-accent" />}
            </button>
          );
        })}
      </div>
      {draft.localProvider === "claude_code" && (
        <label className="mt-3 flex items-center gap-2">
          <span className="text-muted">Modelo de Claude Code</span>
          <select value={draft.localModel ?? ""} onChange={(e) => set({ ...draft, localModel: e.target.value || null })} className={field}>
            <option value="">Predeterminado</option>
            {localModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      )}
    </Section>
  );
}

function KeyRow({ provider, secure, onChanged }: { provider: CloudProvider; secure: boolean; onChanged: () => Promise<void> }) {
  const [key, setKey] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!secure) {
    return (
      <p className="rounded-xl bg-raised p-3 text-muted">
        Las claves API se guardan en el Llavero de macOS, así que requieren la app nativa de OSWI. En este navegador de desarrollo no se guarda nada.
      </p>
    );
  }
  const change = async (method: "ai.key.set" | "ai.key.clear") => {
    setBusy(true);
    setError(null);
    try {
      await rpc(method, { provider: provider.kind, key });
      setKey("");
      setEditing(false);
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  if (provider.key.configured && !editing) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex h-9 items-center gap-2 rounded-xl bg-raised px-3">
          <Check size={14} className="text-ok" aria-hidden="true" /> Clave configurada <span className="tabular-nums text-muted">terminada en {provider.key.last4}</span>
        </span>
        <Button variant="secondary" onClick={() => setEditing(true)}>
          <KeyRound size={14} aria-hidden="true" /> Cambiar
        </Button>
        <Button disabled={busy} onClick={() => void change("ai.key.clear")}>
          <Trash2 size={14} aria-hidden="true" /> Borrar clave
        </Button>
        {error && <span className="text-danger">{error}</span>}
      </div>
    );
  }
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (key.trim()) void change("ai.key.set");
      }}
    >
      <input
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={key}
        onChange={(e) => setKey(e.target.value)}
        placeholder={provider.keyOptional ? "Clave (opcional)" : "Pega tu clave API"}
        aria-label={`Clave API de ${provider.name}`}
        className={`${field} w-72`}
      />
      <Button variant="primary" disabled={busy || !key.trim()} type="submit">
        <KeyRound size={14} /> Guardar en el Llavero
      </Button>
      {editing && <Button onClick={() => (setEditing(false), setKey(""))}><X size={14} aria-hidden="true" /> Cancelar</Button>}
      {error && <span className="text-danger">{error}</span>}
    </form>
  );
}

function CloudPanel({ status, draft, set, reload, save }: { status: AiStatus; draft: AiSettings; set: (s: AiSettings) => void; reload: () => Promise<void>; save: () => Promise<boolean> }) {
  const provider = status.cloud.find((c) => c.kind === draft.cloudProvider) ?? status.cloud[0];
  const model = draft.cloudModels[provider.kind] ?? "";
  const list = useId();
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<ConnectionResult | null>(null);
  const setModel = (value: string) => set({ ...draft, cloudModels: { ...draft.cloudModels, [provider.kind]: value.trim() } });
  const setRole = (role: string, value: string) => {
    const next = { ...draft.roleModels };
    if (value.trim()) next[role] = { provider: next[role]?.provider ?? provider.kind, model: value.trim() };
    else delete next[role];
    set({ ...draft, roleModels: next });
  };
  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      if (!(await save())) return;
      setResult(await rpc<ConnectionResult>("ai.test", { provider: provider.kind, model }));
    } catch (e) {
      setResult({ ok: false, message: e instanceof Error ? e.message : String(e) });
    } finally {
      setTesting(false);
    }
  };
  return (
    <div className="grid gap-3">
      <Section icon={Cloud} title="Inferencia en la nube" hint="Tu equipo piensa a través de la API de un proveedor. Tú eliges y controlas qué modelo trabaja y puedes ver abajo cuál lo hace mejor.">
        <div className="grid gap-3">
          <label className="flex flex-wrap items-center gap-2">
            <span className="w-24 text-muted">Proveedor</span>
            <select
              value={provider.kind}
              onChange={(e) => {
                setResult(null);
                set({ ...draft, cloudProvider: e.target.value as CloudProvider["kind"] });
              }}
              className={field}
            >
              {status.cloud.map((c) => (
                <option key={c.kind} value={c.kind}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {provider.needsAddress && (
            <label className="flex flex-wrap items-center gap-2">
              <span className="w-24 text-muted">Dirección</span>
              <input
                value={draft.customBaseUrl ?? ""}
                onChange={(e) => set({ ...draft, customBaseUrl: e.target.value.trim() || null })}
                placeholder="https://mi-servidor.com/v1"
                spellCheck={false}
                className={`${field} w-80`}
              />
              <span className="text-[12px] text-muted">Debe ser https (http solo para este equipo).</span>
            </label>
          )}
          <div className="flex flex-wrap items-start gap-2">
            <span className="mt-2 w-24 text-muted">Clave API</span>
            <div className="min-w-0 flex-1">
              <KeyRow provider={provider} secure={status.secureStorage} onChanged={reload} />
              <p className="mt-1.5 text-[12px] text-muted">{provider.keyHint}. Se guarda solo en el Llavero de macOS y nunca vuelve a mostrarse completa.</p>
            </div>
          </div>
          <label className="flex flex-wrap items-center gap-2">
            <span className="w-24 text-muted">Modelo</span>
            <input
              list={list}
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder={provider.models.length ? "Elige o escribe un id de modelo" : "Escribe el id del modelo"}
              spellCheck={false}
              className={`${field} w-72`}
            />
            <datalist id={list}>
              {provider.models.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
            <Button variant="secondary" disabled={testing || !model} onClick={() => void test()}>
              {testing ? <Loader2 size={14} className="animate-spin" /> : <Cloud size={14} />} Probar conexión
            </Button>
          </label>
          {result && (
            <p role="status" className={`selectable rounded-xl p-2.5 ${result.ok ? "bg-ok/10 text-ok" : "bg-danger/10 text-danger"}`}>
              {result.ok
                ? `Funciona: ${result.model} respondió en ${((result.ms ?? 0) / 1000).toFixed(1)} s${result.inputTokens != null ? ` (${result.inputTokens} tokens de entrada, ${result.outputTokens ?? "?"} de salida)` : ""}.`
                : result.message}
            </p>
          )}
        </div>
        <p className="mt-3 rounded-xl bg-raised p-3 text-[12px] text-muted">
          Cada token que usa tu equipo cuesta dinero en tu cuenta de {provider.name}. OSWI nunca compra, recarga ni activa nada por ti: el saldo, los límites y el gasto los controlas tú en el panel de tu proveedor.
        </p>
      </Section>
      <Section icon={Users} title="Un modelo por rol" hint="Deja vacío para usar el modelo de arriba. Por ejemplo, un modelo fuerte para el arquitecto y uno más rápido para carpintería.">
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {(Object.keys(roles) as RoleId[]).map((id) => {
            const choice = draft.roleModels[id];
            const other = choice && choice.provider !== provider.kind;
            return (
              <li key={id} className="flex items-center gap-2 rounded-xl bg-raised p-2">
                <RoleMark role={id} size={26} />
                <span className="w-24 shrink-0 truncate text-[12px]">{roles[id].title}</span>
                <input
                  list={list}
                  value={choice?.model ?? ""}
                  onChange={(e) => setRole(id, e.target.value)}
                  placeholder={model || "Predeterminado"}
                  aria-label={`Modelo para ${roles[id].title}`}
                  spellCheck={false}
                  className="h-8 min-w-0 flex-1 rounded-lg bg-active px-2 text-[12px] outline-none focus:ring-2 focus:ring-accent"
                />
                {other && <span className="text-[11px] text-muted">{providerLabel[choice.provider]}</span>}
              </li>
            );
          })}
        </ul>
      </Section>
    </div>
  );
}

const pct = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)} %` : "—");
const tokens = (n: number | null) => (n == null ? "—" : n.toLocaleString("es"));

function StatsTable({ rows, byRole }: { rows: RunStat[]; byRole: boolean }) {
  const head = "px-2 py-1.5 text-right font-medium text-muted first:text-left";
  const cell = "px-2 py-1.5 text-right tabular-nums first:text-left";
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-[12px]">
        <thead>
          <tr>
            <th className={head}>{byRole ? "Rol y modelo" : "Modelo"}</th>
            <th className={head}>Ejecuciones</th>
            <th className={head}>Terminadas</th>
            <th className={head}>Tiempo medio</th>
            <th className={head}>Tokens (entrada / salida)</th>
            <th className={head}>Herramientas</th>
            <th className={head}>Reintentos</th>
            <th className={head}>Meta lograda</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.provider}|${r.model}|${r.role}`} className="border-t border-line">
              <td className={cell}>
                {r.role && <span className="mr-1.5 text-muted">{roles[r.role as RoleId]?.title ?? r.role}:</span>}
                <span className="font-medium">{r.model ?? "sin especificar"}</span> <span className="text-muted">{providerLabel[r.provider]}</span>
              </td>
              <td className={cell}>{r.runs}</td>
              <td className={cell}>{pct(r.completed, r.runs)}</td>
              <td className={cell}>{r.avgSeconds.toFixed(1)} s</td>
              <td className={cell} title={r.runsWithTokens < r.runs ? `Solo ${r.runsWithTokens} de ${r.runs} ejecuciones informaron tokens` : undefined}>
                {tokens(r.inputTokens)} / {tokens(r.outputTokens)}
              </td>
              <td className={cell}>{r.toolCalls}</td>
              <td className={cell}>{r.retries}</td>
              <td className={cell}>{r.goalChecked ? `${r.goalMet} de ${r.goalChecked}` : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Performance() {
  const [stats, setStats] = useState<RunStats | null>(null);
  const [byRole, setByRole] = useState(false);
  useEffect(() => {
    void rpc<RunStats>("runs.stats").then(setStats).catch(() => setStats({ byModel: [], byRole: [] }));
  }, []);
  const rows = stats ? (byRole ? stats.byRole : stats.byModel) : [];
  return (
    <Section icon={BarChart3} title="Rendimiento de modelos" hint="Lo que cada modelo hizo de verdad en tus proyectos. «—» significa que el proveedor no informó ese dato.">
      {stats && rows.length === 0 ? (
        <p className="text-muted">Aún no hay ejecuciones. Cuando tu equipo trabaje, aquí verás qué modelo lo hace mejor.</p>
      ) : (
        <>
          <div className="mb-2">
            <Segmented<"model" | "role"> value={byRole ? "role" : "model"} onChange={(v) => setByRole(v === "role")} options={[{ id: "model", label: "Por modelo" }, { id: "role", label: "Por rol" }]} />
          </div>
          <StatsTable rows={rows} byRole={byRole} />
          <p className="mt-2 text-[12px] text-muted">«Meta lograda» cuenta las ejecuciones cuyo resultado, al revisarlo el arquitecto al final, cumplió lo que pediste.</p>
        </>
      )}
    </Section>
  );
}

function Body({ onClose }: { onClose: () => void }) {
  const { status, error, reload } = useAiStatus();
  const [draft, setDraft] = useState<AiSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (status && !draft) setDraft(status.settings);
  }, [status, draft]);

  if (error) return <Banner>{error}</Banner>;
  if (!status || !draft) return <Loader2 className="mx-auto my-10 animate-spin text-muted" />;

  const dirty = JSON.stringify(draft) !== JSON.stringify(status.settings);
  const set = (next: AiSettings) => {
    setSaved(false);
    setDraft(next);
  };
  const save = async () => {
    setSaving(true);
    setProblem(null);
    try {
      await rpc("ai.settings.set", { settings: draft });
      await reload();
      setSaved(true);
      return true;
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setSaving(false);
    }
  };
  const blocked = !status.ready && !dirty ? status.message : null;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-[15px] font-semibold"><Cpu size={18} className="text-muted" aria-hidden="true" />Motor de IA</h3>
          <p className="text-[12px] text-muted">Quién piensa y trabaja en tus proyectos nuevos. Cada proyecto conserva el motor con el que empezó.</p>
        </div>
        <Segmented<"local" | "cloud">
          value={draft.engine}
          onChange={(engine) => set({ ...draft, engine })}
          options={[
            { id: "local", label: <span className="flex items-center gap-1.5"><Laptop size={14} /> Local</span> },
            { id: "cloud", label: <span className="flex items-center gap-1.5"><Cloud size={14} /> Nube</span> },
          ]}
        />
      </div>
      {blocked && <Banner>{blocked}</Banner>}
      {!blocked && dirty && <p className="text-[12px] text-muted">Hay cambios sin guardar.</p>}
      {draft.engine === "local" ? (
        <LocalPanel status={status} draft={draft} set={set} />
      ) : (
        <CloudPanel status={status} draft={draft} set={set} reload={reload} save={save} />
      )}
      <div className="flex items-center justify-end gap-3">
        {problem && <span className="selectable text-danger">{problem}</span>}
        {saved && !dirty && <span className="flex items-center gap-1 text-ok"><Check size={14} /> Guardado</span>}
        <Button variant="primary" disabled={saving || !dirty} onClick={() => void save()}>
          {saving ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Save size={14} aria-hidden="true" />} Guardar ajustes
        </Button>
        <Button onClick={onClose}>Cerrar</Button>
      </div>
      <Performance />
    </div>
  );
}

export function SettingsDialog() {
  const open = useStore((s) => s.settingsOpen);
  const close = () => useStore.getState().toggle("settingsOpen");
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && useStore.getState().toggle("settingsOpen");
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4" onClick={close}>
          <motion.div
            role="dialog"
            aria-label="Ajustes"
            initial={{ scale: 0.96, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96, y: 10 }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-full w-[820px] max-w-full overflow-y-auto rounded-3xl bg-raised p-5 shadow-float"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <h2 className="flex items-center gap-2 font-display text-[20px] font-semibold"><SettingsIcon size={18} aria-hidden="true" />Ajustes</h2>
              <Button onClick={close} aria-label="Cerrar" title="Cerrar">
                <X size={16} />
              </Button>
            </div>
            <Body onClose={close} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
