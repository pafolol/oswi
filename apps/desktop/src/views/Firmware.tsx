import Editor, { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor/editor/editor.api";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import "monaco-editor/languages/definitions/cpp/register";
import "monaco-editor/languages/definitions/markdown/register";
import { FileCode } from "lucide-react";
import { useState } from "react";
import { Empty } from "../components/ui";
import { useStore } from "../lib/store";

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });

const language = (path: string) => (/\.(ino|c|cc|cpp|h|hpp)$/.test(path) ? "cpp" : path.endsWith(".md") ? "markdown" : "plaintext");

export default function Firmware() {
  const files = useStore((s) => s.snapshot!.graph.firmware);
  const theme = useStore((s) => s.theme);
  const [path, setPath] = useState<string | null>(null);
  const file = files.find((f) => f.path === path) ?? files.find((f) => f.path.endsWith(".ino")) ?? files[0];

  if (!file) return <Empty title="No firmware yet">Source files appear here when the Firmware Engineer writes them.</Empty>;

  return (
    <div className="flex h-full flex-col">
      <p className="border-b border-line bg-raised px-4 py-1.5 text-warn">
        Not compiled. Compiling is not built yet, so treat this code as untested.
      </p>
      <div className="flex min-h-0 flex-1">
        <ul className="w-48 shrink-0 overflow-y-auto border-r border-line p-1.5">
          {files.map((f) => (
            <li key={f.path}>
              <button
                type="button"
                onClick={() => setPath(f.path)}
                className={`flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left ${f.path === file.path ? "bg-active" : "hover:bg-hover"}`}
              >
                <FileCode size={13} className="shrink-0 text-muted" />
                <span className="truncate" title={f.path}>
                  {f.path}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="selectable min-w-0 flex-1">
          <Editor
            path={file.path}
            value={file.content}
            language={language(file.path)}
            theme={theme === "dark" ? "vs-dark" : "vs"}
            options={{ readOnly: true, minimap: { enabled: false }, fontSize: 12.5, scrollBeyondLastLine: false, automaticLayout: true, padding: { top: 10 } }}
          />
        </div>
      </div>
    </div>
  );
}
