import { Presentation as Icon } from "lucide-react";
import { Suspense, lazy, useState } from "react";
import { useStore } from "../lib/store";
import { Button } from "./ui";

const Presentation = lazy(() => import("../views/Presentation").then((m) => ({ default: m.Presentation })));

export function PresentationButton({ disabled }: { disabled?: boolean }) {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" disabled={disabled} onClick={() => setOpen(true)}>
        <Icon size={16} aria-hidden="true" /> Presentación
      </Button>
      {open && (
        <Suspense fallback={null}>
          <Presentation project={projectId} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
