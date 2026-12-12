import { Globe, GitFork, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { licenceLabel, provenanceOf, useCommunity, type Provenance } from "../lib/community";
import { useStore } from "../lib/store";
import { Button } from "./ui";

/** Gallery button (always) and publish button (inside a project with parts). */
export function CommunityButtons() {
  const hasParts = useStore((s) => (s.snapshot?.graph.parts.length ?? 0) > 0);
  const activeId = useStore((s) => s.activeId);
  const open = useCommunity((s) => s.open);
  const { setOpen, setPublishOpen } = useCommunity.getState();
  return (
    <>
      <Button onClick={() => setOpen(!open)} aria-pressed={open} aria-label="Comunidad" title="Comunidad: explora y haz fork de productos de otras personas">
        <Globe size={16} aria-hidden="true" />
      </Button>
      {activeId && (
        <Button onClick={() => setPublishOpen(true)} disabled={!hasParts} aria-label="Publicar en la comunidad" title={hasParts ? "Publicar en la comunidad (te pedimos confirmar antes de subir nada)" : "Agrega piezas al diseño para poder publicarlo"}>
          <Upload size={16} aria-hidden="true" />
        </Button>
      )}
    </>
  );
}

/** “Fork de …” credit for projects that began as a community fork. */
export function ForkCredit() {
  const id = useStore((s) => s.activeId);
  const [from, setFrom] = useState<Provenance | null>(null);
  useEffect(() => {
    setFrom(null);
    if (!id) return;
    let live = true;
    provenanceOf(id).then((p) => live && setFrom(p), () => {});
    return () => void (live = false);
  }, [id]);
  if (!from) return null;
  return (
    <span className="ml-2 flex min-w-0 items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-[12px] text-accent" title={`Fork de ${from.title}, por ${from.author}. Licencia ${licenceLabel(from.licence)}`}>
      <GitFork size={14} className="shrink-0" aria-hidden="true" />
      <span className="truncate">
        Fork de {from.title}, por {from.author}
      </span>
    </span>
  );
}
