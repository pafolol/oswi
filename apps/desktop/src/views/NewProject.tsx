import { ArrowUp } from "lucide-react";
import { useState } from "react";
import { Button, Segmented } from "../components/ui";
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
    <div className="flex h-full flex-col">
      <div data-tauri-drag-region className="h-12 shrink-0" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-8 pt-[12vh] pb-12">
          <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.02em]">What do you want to build?</h1>
          <p className="mt-2 text-[14px] text-muted">
            Describe a physical product. A team of engineering agents will plan it, choose parts, wire them and write the firmware.
          </p>

          <div className="mt-7 rounded-xl border border-line bg-canvas shadow-[0_8px_30px_#0000000d] focus-within:border-accent">
            <textarea
              autoFocus
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void create();
              }}
              rows={5}
              maxLength={8000}
              aria-label="Product description"
              placeholder="A wearable that reads signs aloud, with parts costing under $100…"
              data-bare
              className="selectable block w-full resize-none bg-transparent px-4 pt-3.5 text-[15px] leading-relaxed outline-none placeholder:text-faint"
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
                className="h-7 rounded-md border border-line bg-canvas px-1.5"
              >
                <option value="claude_code">Claude Code</option>
                <option value="codex">Codex</option>
              </select>
              <select aria-label="Model" value={model} onChange={(e) => setModel(e.target.value)} className="h-7 rounded-md border border-line bg-canvas px-1.5">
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
                Start engineering <ArrowUp size={14} />
              </Button>
            </div>
          </div>
          {status && !status.authenticated && <p className="mt-2 text-danger">{status.help}</p>}
          <p className="mt-2 text-[12px] text-faint">
            {mode === "autopilot"
              ? "Agents run the whole plan without stopping. They can only change this project."
              : "You approve the plan before engineers start working."}
          </p>

          <div className="mt-8 flex flex-wrap gap-2">
            {examples.map((e) => (
              <Button key={e.label} variant="secondary" onClick={() => setPrompt(e.prompt)}>
                {e.label}
              </Button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
