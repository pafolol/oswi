import { Box } from "lucide-react";
import { picture } from "../lib/shop";
import { useStore } from "../lib/store";
import { swatch } from "../lib/textures";
import { PartArt } from "./PartArt";

export function PartPicture({ catalogId, className = "" }: { catalogId: string | null; className?: string }) {
  const component = useStore((s) => (catalogId ? s.catalog[catalogId] : undefined));
  const material = useStore((s) => (catalogId ? s.materials[catalogId] : undefined));
  const url = picture(catalogId) ?? (catalogId ? swatch(catalogId) : null);
  return (
    <span className={`grid aspect-[4/3] shrink-0 place-items-center overflow-hidden rounded-2xl ${url ? "bg-white" : "bg-active"} ${className}`}>
      {url ? <img src={url} alt="" className="size-full object-cover" /> : component ? (
        <PartArt component={component} width={70} height={54} />
      ) : material ? (
        <span className="size-1/2 rounded-full shadow-float" style={{ background: material.color }} />
      ) : (
        <Box size={26} className="text-faint" />
      )}
    </span>
  );
}
