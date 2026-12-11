import { ArrowUp } from "lucide-react";
import { useState } from "react";
import { Button, RoleMark, Segmented } from "../components/ui";
import { rpc } from "../lib/transport";
import { useStore } from "../lib/store";
import type { Mode, Project, ProviderKind } from "../lib/types";

const examples = [
  {
    label: "Obstacle-avoiding rover",
    prompt: "Design an autonomous rover that navigates around obstacles, costs less than $100, and can be built using commonly available components.",
  },
  { label: "Desk air monitor", prompt: "A small desk device that shows temperature and motion on an OLED screen, powered over USB." },
  { label: "Servo pet feeder", prompt: "A pet feeder that releases a portion of dry food with a servo when I press a button." },
];

const models: Record<ProviderKind, { id: string; label: string }[]> = {
  claude_code: [
    { id: "", label: "Default model" },
    { id: "sonnet", label: "Sonnet" },
    { id: "opus", label: "Opus" },
    { id: "haiku", label: "Haiku" },
  ],
  codex: [{ id: "", label: "Default model" }],
};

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
          <div className="flex justify-center -space-x-1.5">
            {(["chief", "woodworking", "mechanical", "electronics", "firmware", "quality"] as const).map((role) => (
              <RoleMark key={role} role={role} size={40} />
            ))}
          </div>
          <h1 className="mt-5 text-[40px] leading-[1.1] font-bold tracking-[-0.02em]">What do you want to make?</h1>
          <p className="mx-auto mt-3 max-w-md text-[15px] text-muted">Furniture, a gadget, a printed part. Describe it and watch your team design it, then show you how to build it.</p>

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
              aria-label="Product description"
              placeholder="A wooden desk 140 cm wide with a monitor shelf, for under $150…"
              data-bare
              className="selectable block w-full resize-none bg-transparent px-5 pt-4 text-[16px] leading-relaxed outline-none placeholder:text-faint"
            />
            <div className="flex flex-wrap items-center gap-2 px-3 pt-1 pb-3">
              <select
                aria-label="Agent provider"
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
              <select aria-label="Model" value={model} onChange={(e) => setModel(e.target.value)} className="h-8 rounded-full bg-active px-3">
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
                  { id: "collaborative", label: "Review the plan" },
                  { id: "autopilot", label: "Autopilot" },
                ]}
              />
              <Button variant="primary" className="ml-auto" disabled={!ready} onClick={() => void create()}>
                Start designing <ArrowUp size={14} />
              </Button>
            </div>
          </div>
          {status && !status.authenticated && <p className="mt-2 text-danger">{status.help}</p>}
          <p className="mt-3 text-[12.5px] text-muted">
            {mode === "autopilot"
              ? "Your team runs the whole plan without stopping, except to ask about something you didn’t say, like the material. It can only change this project."
              : "You approve the plan before anyone starts."}
          </p>

          <div className="mt-8 flex flex-wrap justify-center gap-2">
            {examples.map((e) => (
              <Button key={e.label} variant="secondary" className="!h-10 !px-5 !bg-raised shadow-float" onClick={() => setPrompt(e.prompt)}>
                {e.label}
              </Button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
