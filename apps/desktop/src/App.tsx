import { PanelLeft, PanelRight, Search, Square, X } from "lucide-react";
import { lazy, Suspense, useEffect } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { CommandPalette } from "./components/CommandPalette";
import { Inspector } from "./components/Inspector";
import { Sidebar, views } from "./components/Sidebar";
import { Button, Empty, StatusDot } from "./components/ui";
import { useStore } from "./lib/store";
import type { ProjectStatus } from "./lib/types";
import { Components } from "./views/Components";
import { Conversation } from "./views/Conversation";
import { Electronics } from "./views/Electronics";
import { HistoryView } from "./views/History";
import { NewProject } from "./views/NewProject";

const Viewport = lazy(() => import("./components/Viewport"));
const MissionControl = lazy(() => import("./views/MissionControl"));
const Firmware = lazy(() => import("./views/Firmware"));

const statusText: Record<ProjectStatus, string> = {
  idle: "Ready",
  planning: "Planning",
  awaiting_approval: "Plan needs your approval",
  executing: "Engineers working",
  failed: "Stopped with errors",
};

function Toolbar() {
  const snapshot = useStore((s) => s.snapshot);
  const view = useStore((s) => s.view);
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const { toggle, run } = useStore.getState();
  return (
    <header data-tauri-drag-region className={`flex h-12 shrink-0 items-center gap-2 border-b border-line pr-3 ${sidebarOpen ? "pl-3" : "pl-20"}`}>
      <Button onClick={() => toggle("sidebarOpen")} aria-label="Toggle sidebar" title="Toggle sidebar  ⌘B">
        <PanelLeft size={15} />
      </Button>
      <h1 data-tauri-drag-region className="truncate font-semibold">
        {snapshot?.project.name}
      </h1>
      <span data-tauri-drag-region className="text-muted">
        {views.find((v) => v.id === view)?.label}
      </span>
      <div data-tauri-drag-region className="h-full flex-1" />
      {snapshot && (
        <span className="flex items-center gap-1.5 whitespace-nowrap text-muted">
          <StatusDot status={snapshot.project.status} />
          {statusText[snapshot.project.status]}
        </span>
      )}
      {snapshot?.running && (
        <Button variant="secondary" onClick={() => void run("projects.cancel", { id: snapshot.project.id })}>
          <Square size={11} fill="currentColor" /> Stop
        </Button>
      )}
      <Button onClick={() => toggle("paletteOpen")} aria-label="Search commands" title="Commands  ⌘K">
        <Search size={15} />
      </Button>
      <Button onClick={() => toggle("inspectorOpen")} aria-label="Toggle inspector" title="Toggle preview  ⌘J">
        <PanelRight size={15} />
      </Button>
    </header>
  );
}

function CentralView() {
  const view = useStore((s) => s.view);
  switch (view) {
    case "workspace":
      return <Conversation />;
    case "mission":
      return <MissionControl />;
    case "assembly":
      return <Viewport />;
    case "electronics":
      return <Electronics />;
    case "firmware":
      return <Firmware />;
    case "components":
      return <Components />;
    case "history":
      return <HistoryView />;
  }
}

export default function App() {
  const ready = useStore((s) => s.ready);
  const error = useStore((s) => s.error);
  const system = useStore((s) => s.system);
  const activeId = useStore((s) => s.activeId);
  const loaded = useStore((s) => s.snapshot !== null);
  const view = useStore((s) => s.view);
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const inspectorOpen = useStore((s) => s.inspectorOpen);
  const theme = useStore((s) => s.theme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const stop = useStore.getState().boot();
    return () => void stop.then((s) => s());
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const s = useStore.getState();
      const index = Number(e.key) - 1;
      if (e.key === "k") s.toggle("paletteOpen");
      else if (e.key === "b") s.toggle("sidebarOpen");
      else if (e.key === "j") s.toggle("inspectorOpen");
      else if (e.key === "n") void s.open(null);
      else if (s.activeId && views[index]) s.setView(views[index].id);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!ready) return <Empty title="Starting OSWI">Preparing the local database.</Empty>;
  if (!system) return <Empty title="Backend not connected">{error}</Empty>;

  const showInspector = inspectorOpen && view !== "assembly" && view !== "components" && view !== "mission";

  return (
    <div className="flex h-full">
      {sidebarOpen && <Sidebar />}
      <main className="flex min-w-0 flex-1 flex-col">
        {!activeId ? (
          <NewProject />
        ) : (
          <>
            <Toolbar />
            {!loaded ? (
              <Empty title="Opening project" />
            ) : (
              <Group orientation="horizontal" className="min-h-0 flex-1">
                <Panel id="center" minSize={360}>
                  <Suspense fallback={<Empty title="Loading" />}>
                    <CentralView />
                  </Suspense>
                </Panel>
                {showInspector && (
                  <>
                    <Separator />
                    <Panel id="inspector" defaultSize="42%" minSize={300}>
                      <Inspector />
                    </Panel>
                  </>
                )}
              </Group>
            )}
          </>
        )}
      </main>
      <CommandPalette />
      {error && (
        <div role="alert" className="fixed bottom-4 left-1/2 z-50 flex max-w-xl -translate-x-1/2 items-center gap-3 rounded-lg border border-line bg-raised py-2 pr-2 pl-3.5 shadow-xl">
          <span className="size-1.5 shrink-0 rounded-full bg-danger" />
          <span className="selectable">{error}</span>
          <Button onClick={() => useStore.getState().dismissError()} aria-label="Dismiss">
            <X size={14} />
          </Button>
        </div>
      )}
    </div>
  );
}
