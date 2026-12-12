import { Download } from "lucide-react";
import { useState, type ReactNode } from "react";
import { saveFile } from "../lib/fileData";
import { Button } from "./ui";

/** Downloads one file of the project's manifest. Says so when it cannot. */
export function DownloadButton({ project, path, children, title }: { project: string; path: string; children: ReactNode; title?: string }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  return (
    <Button
      variant="secondary"
      title={title ?? path}
      disabled={state === "busy"}
      onClick={() => {
        setState("busy");
        saveFile(project, path).then(
          () => setState("idle"),
          () => setState("failed"),
        );
      }}
    >
      <Download size={16} aria-hidden="true" /> {state === "failed" ? "No se pudo descargar" : children}
    </Button>
  );
}
