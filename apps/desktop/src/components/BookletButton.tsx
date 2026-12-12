import { BookOpen, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { useStore } from "../lib/store";
import { Button } from "./ui";

export function BookletButton({ disabled }: { disabled?: boolean }) {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const [busy, setBusy] = useState(false);
  const open = async () => {
    setBusy(true);
    await useStore.getState().run("booklet.open", { id: projectId });
    setBusy(false);
  };
  return (
    <Button variant="secondary" disabled={disabled || busy} onClick={() => void open()}>
      {busy ? <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <BookOpen size={16} aria-hidden="true" />}
      {busy ? "Preparando…" : "Cuadernillo en PDF"}
    </Button>
  );
}
