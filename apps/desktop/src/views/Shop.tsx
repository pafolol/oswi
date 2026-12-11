import { ArrowUp, ExternalLink, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Prose } from "../components/Activity";
import { PartPicture } from "../components/PartPicture";
import { Pet } from "../components/Pet";
import { Button, Empty } from "../components/ui";
import { priceRange, useShoppingList } from "../lib/shop";
import { useStore } from "../lib/store";
import type { ShopLine } from "../lib/types";

function Item({ line }: { line: ShopLine }) {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const open = (store: string) =>
    void useStore.getState().run("shop.open", line.catalog_id ? { component: line.catalog_id, store } : { id: projectId, part: line.part_ids[0], store });
  return (
    <li className="flex flex-col rounded-3xl bg-raised p-3 shadow-float">
      <div className="relative">
        <PartPicture catalogId={line.catalog_id} className="w-full" />
        {line.quantity > 1 && <span className="absolute top-2 right-2 rounded-full bg-accent px-2.5 py-0.5 font-semibold text-accent-ink">× {line.quantity}</span>}
      </div>
      <h3 className="mt-3 text-[15px] leading-snug font-semibold">{line.name}</h3>
      {line.price_low !== null && line.price_high !== null ? (
        <p className="mt-1">
          <span className="font-display text-[19px] font-semibold">{priceRange(line.price_low, line.price_high)}</span>
          <span className="text-muted">{line.quantity > 1 ? " each" : ""}</span>
          {!line.price_seen_in_a_store && <span className="block text-[11.5px] text-muted">Our estimate</span>}
        </p>
      ) : (
        <p className="mt-1 text-muted">
          {line.catalog_id || line.search ? "No price yet" : `Make or find this one${line.size_mm ? `, about ${line.size_mm.map((v) => Math.round(v)).join(" × ")} mm` : ""}`}
        </p>
      )}
      {line.description && <p className="mt-1 line-clamp-2 text-[12.5px] text-muted">{line.description}</p>}
      {line.stores.length > 0 && (
        <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
          {line.stores.map((s) => (
            <Button key={s.store} variant="secondary" className="!h-7 !px-2.5 text-[12px]" onClick={() => open(s.store)} title={s.price === null ? `Search ${s.store}` : `Open at ${s.store}`}>
              {s.store}
              {s.price !== null && <span className="text-muted">${s.price.toFixed(2)}</span>}
              <ExternalLink size={11} />
            </Button>
          ))}
        </div>
      )}
    </li>
  );
}

const ideas = ["How much will this cost me?", "What is each part for?", "Can I make it cheaper?"];

type Message = { seq: number; from: "you" | "advisor"; text: string };

function Advisor() {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const events = useStore((s) => s.snapshot!.events);
  const busy = useStore((s) => s.snapshot!.advisorBusy);
  const streaming = useStore((s) => Object.values(s.streaming).find((x) => x.role === "economist")?.text);
  const [text, setText] = useState("");
  const chat = useRef<HTMLDivElement>(null);
  const messages = events.flatMap((e): Message[] => {
    const p = e.payload;
    if (p.type === "ShopMessage") return [{ seq: e.seq, from: "you", text: p.text }];
    if (p.type === "AgentMessage" && p.role === "economist") return [{ seq: e.seq, from: "advisor", text: p.text }];
    if (p.type === "AgentFinished" && p.role === "economist" && !p.ok && p.error !== "cancelled")
      return [{ seq: e.seq, from: "advisor", text: `I couldn’t answer that: ${p.error ?? "something went wrong"}` }];
    return [];
  });

  useEffect(() => {
    chat.current?.scrollTo({ top: chat.current.scrollHeight });
  }, [messages.length, streaming, busy]);

  const ask = async (question: string) => {
    if (!question.trim() || busy) return;
    if (await useStore.getState().run("shop.ask", { id: projectId, text: question })) setText("");
  };

  return (
    <aside className="flex w-[360px] shrink-0 flex-col border-l border-line bg-raised">
      <div className="flex items-center gap-3 px-4 pt-3">
        <Pet role="economist" mood={busy ? "working" : messages.length ? "happy" : "idle"} size={76} />
        <div>
          <h2 className="text-[17px] font-semibold">Money advisor</h2>
          <p className="text-muted">{busy ? "Thinking about it…" : "Ask me about parts and prices"}</p>
        </div>
      </div>
      <div ref={chat} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {messages.length === 0 && (
          <div className="flex flex-col items-start gap-2">
            {ideas.map((idea) => (
              <Button key={idea} variant="secondary" disabled={busy} onClick={() => void ask(idea)}>
                {idea}
              </Button>
            ))}
          </div>
        )}
        {messages.map((m) =>
          m.from === "you" ? (
            <div key={m.seq} className="selectable ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-md bg-accent px-3.5 py-2 whitespace-pre-wrap text-accent-ink">
              {m.text}
            </div>
          ) : (
            <div key={m.seq} className="w-fit max-w-[94%] rounded-2xl rounded-bl-md bg-active px-3.5 py-2">
              <Prose text={m.text} />
            </div>
          ),
        )}
        {busy && (
          <div className="w-fit max-w-[94%] rounded-2xl rounded-bl-md bg-active px-3.5 py-2">
            {streaming ? <Prose text={streaming} /> : <span className="text-muted">Looking at your list…</span>}
          </div>
        )}
      </div>
      <div className="m-3 flex items-end gap-2 rounded-3xl bg-active py-2 pr-2 pl-4 focus-within:ring-2 focus-within:ring-accent">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void ask(text);
            }
          }}
          rows={1}
          aria-label="Ask the money advisor"
          placeholder="Ask a question"
          data-bare
          className="selectable field-sizing-content max-h-32 flex-1 resize-none bg-transparent py-1 outline-none placeholder:text-faint"
        />
        {busy ? (
          <Button variant="secondary" className="w-8 !px-0" onClick={() => void useStore.getState().run("shop.stop", { id: projectId }).then(() => useStore.getState().refresh())} aria-label="Stop">
            <Square size={10} fill="currentColor" />
          </Button>
        ) : (
          <Button variant="primary" className="w-8 !px-0" disabled={!text.trim()} onClick={() => void ask(text)} aria-label="Send">
            <ArrowUp size={16} />
          </Button>
        )}
      </div>
    </aside>
  );
}

export default function Shop() {
  const list = useShoppingList();
  const buy = list?.lines.filter((l) => l.catalog_id || l.search) ?? [];
  const make = list?.lines.filter((l) => !l.catalog_id && !l.search) ?? [];
  return (
    <div className="flex h-full">
      <div className="board min-w-0 flex-1 overflow-y-auto p-5">
        {!list ? (
          <Empty title="Making your list" />
        ) : list.lines.length === 0 ? (
          <Empty title="Nothing to buy yet">Parts show up here as your team adds them.</Empty>
        ) : (
          <>
            {list.total_high > 0 && (
              <header className="mb-4">
                <h1 className="text-[28px] leading-tight font-semibold">{priceRange(list.total_low, list.total_high)}</h1>
                {list.budget_usd !== null && (
                  <p className={`mt-0.5 font-semibold ${list.total_low > list.budget_usd ? "text-danger" : list.total_high > list.budget_usd ? "text-warn" : "text-ok"}`}>
                    {list.total_low > list.budget_usd
                      ? `Over your $${list.budget_usd} budget`
                      : list.total_high > list.budget_usd
                        ? `Might go over your $${list.budget_usd} budget, depending on where you buy`
                        : `Within your $${list.budget_usd} budget`}
                  </p>
                )}
                <p className="max-w-xl text-muted">
                  For everything below, without shipping, tax or tools.
                  {list.prices_checked_on && ` Prices were looked up on ${list.prices_checked_on} and change often, so check the store.`}
                  {list.parts_without_price > 0 && ` ${list.parts_without_price} of them have no price yet.`}
                </p>
              </header>
            )}
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">
              {buy.map((line) => (
                <Item key={line.catalog_id ?? line.part_ids[0]} line={line} />
              ))}
            </ul>
            {make.length > 0 && (
              <>
                <h2 className="mt-6 mb-3 text-[17px] font-semibold">Pieces to make or find</h2>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">
                  {make.map((line) => (
                    <Item key={line.catalog_id ?? line.part_ids[0]} line={line} />
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
      <Advisor />
    </div>
  );
}
