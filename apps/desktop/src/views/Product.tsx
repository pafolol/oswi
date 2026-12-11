import { AtWork } from "../components/AtWork";
import { Dimensions } from "../components/Dimensions";
import { Findings } from "../components/Findings";
import { PartCard } from "../components/PartCard";
import { Presence } from "../components/Presence";
import { ShareDialog } from "../components/ShareDialog";
import Viewport from "../components/Viewport";
import { useStore } from "../lib/store";

export default function Product() {
  const part = useStore((s) => s.snapshot!.graph.parts.find((p) => p.id === s.selectedPart));
  const empty = useStore((s) => s.snapshot!.graph.parts.length === 0);
  if (empty) return <AtWork />;
  return (
    <div className="relative h-full">
      <Viewport />
      <Presence />
      <Findings />
      <ShareDialog />
      <Dimensions />
      {part && <PartCard key={part.id} part={part} />}
    </div>
  );
}
