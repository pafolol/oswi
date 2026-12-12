import { ExternalLink, Wrench } from "lucide-react";
import { hasToolLink, openToolLink, toolPicture } from "../lib/shop";
import { Button } from "./ui";

/** Tool photo in a fixed box (size and corners come from `className`); a wrench stands in until the photo exists. */
/** Decorative: every caller shows the tool name next to it. */
export function ToolPicture({ id, className }: { id: string; className: string }) {
  const url = toolPicture(id);
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden ${url ? "bg-white" : "bg-active"} ${className}`}>
      {url ? <img src={url} alt="" loading="lazy" className="size-full object-cover" /> : <Wrench size={18} className="text-faint" aria-hidden="true" />}
    </span>
  );
}

/** Store search buttons for a tool; nothing for ids without a link. */
export function ToolStores({ id, name, stores = ["Amazon", "AliExpress"] }: { id: string; name: string; stores?: string[] }) {
  if (!hasToolLink(id)) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {stores.map((store) => (
        <Button key={store} variant="secondary" className="!h-7 !px-2.5 text-[12px]" onClick={() => void openToolLink(id, store)} title={`Buscar ${name} en ${store}`} aria-label={`Buscar ${name} en ${store}`}>
          {store}
          <ExternalLink size={11} aria-hidden="true" />
        </Button>
      ))}
    </div>
  );
}
