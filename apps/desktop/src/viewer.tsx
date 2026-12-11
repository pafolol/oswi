// Standalone 3D viewer for shared designs (served at /viewer/?id=<id>, embedded by apps/share/p.php).
import { Component as ReactComponent, StrictMode, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import components from "../../../assets/catalog/components.json";
import Viewport from "./components/Viewport";
import { useStore, type Theme } from "./lib/store";
import type { Component, Graph, Snapshot } from "./lib/types";
import "./styles.css";

const params = new URLSearchParams(location.search);
const id = params.get("id") ?? "";
const asked = params.get("theme");
const theme: Theme = asked === "light" || asked === "dark" ? asked : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
document.documentElement.dataset.theme = theme;

const catalog = Object.fromEntries((components as unknown as Component[]).map((c) => [c.id, c]));

function snapshotOf(name: string, prompt: string, graph: Graph): Snapshot {
  const at = new Date().toISOString();
  return {
    project: { id, name, prompt, mode: "autopilot", provider: "claude_code", model: null, status: "idle", revision: 0, created_at: at, updated_at: at },
    graph: { ...graph, wires: graph.wires ?? [] },
    tasks: [],
    events: [],
    findings: [],
    running: false,
    advisorBusy: false,
    guide: [],
    missingTools: [],
    fabrication: null,
    files: null,
  };
}

const Note = ({ children }: { children: string }) => <div className="flex h-full items-center justify-center text-muted">{children}</div>;

// A malformed shared design must show the error note, not a blank frame.
class Guard extends ReactComponent<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render = () => (this.state.failed ? <Note>No se pudo cargar el diseño</Note> : this.props.children);
}

function Viewer() {
  const [state, setState] = useState<"loading" | "ready" | "error">(/^[A-Za-z0-9]{8}$/.test(id) ? "loading" : "error");
  useEffect(() => {
    if (state !== "loading") return;
    fetch(`/p/${id}.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((design) => {
        if (!Array.isArray(design?.graph?.parts)) throw new Error("invalid design");
        // select only touches local state, so the store's real actions are safe here.
        useStore.setState({ catalog, theme, snapshot: snapshotOf(design.name, design.prompt, design.graph) });
        setState("ready");
      })
      .catch(() => setState("error"));
  }, [state]);
  if (state === "loading") return <Note>Cargando diseño…</Note>;
  if (state === "error") return <Note>No se pudo cargar el diseño</Note>;
  return (
    <Guard>
      <Viewport />
    </Guard>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Viewer />
  </StrictMode>,
);
