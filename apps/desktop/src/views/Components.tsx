import { Search } from "lucide-react";
import { useState } from "react";
import { useStore } from "../lib/store";

export function Components() {
  const catalog = useStore((s) => s.catalog);
  const [query, setQuery] = useState("");
  const list = Object.values(catalog).filter((c) => `${c.name} ${c.category} ${c.description}`.toLowerCase().includes(query.toLowerCase()));
  return (
    <div className="flex h-full flex-col">
      <label className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <Search size={14} className="text-muted" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the catalog" data-bare className="selectable flex-1 bg-transparent outline-none placeholder:text-faint" />
        <span className="text-faint">{list.length} components</span>
      </label>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {list.map((c) => (
          <details key={c.id} className="border-b border-line px-4 py-2.5">
            <summary className="flex cursor-pointer list-none items-center gap-3">
              <span className="w-72 shrink-0 truncate font-medium">{c.name}</span>
              <span className="w-32 shrink-0 text-muted">{c.category.replace(/_/g, " ")}</span>
              <span className="flex-1 text-muted tabular-nums">{c.dimensions_mm.join(" × ")} mm</span>
              <span className={c.verification === "unverified" ? "text-warn" : "text-ok"}>{c.verification.replace(/_/g, " ")}</span>
            </summary>
            <div className="selectable mt-2 max-w-3xl space-y-1.5 text-muted">
              <p>{c.description}</p>
              {c.pins.length > 0 && <p>Pins: {c.pins.map((p) => p.name).join(", ")}</p>}
              {c.references.map((r) => (
                <p key={r} className="break-all">
                  Reference to verify against: {r}
                </p>
              ))}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
