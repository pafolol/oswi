import { ArrowUp, CalendarCheck, CircleHelp, ExternalLink, Hammer, Loader, MessageCircle, PiggyBank, Plus, Puzzle, ShoppingBag, Square, Store, TriangleAlert, Wallet, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Prose } from "../components/Activity";
import { PartPicture } from "../components/PartPicture";
import { Pet } from "../components/Pet";
import { ToolPicture, ToolStores } from "../components/ToolPicture";
import { EmptyState, Card, SectionHeader, Skeleton } from "../components/kit";
import { toneIcon } from "../components/icons";
import { Button } from "../components/ui";
import { hasToolLink, priceRange, useShoppingList } from "../lib/shop";
import { useStore } from "../lib/store";
import type { ShopLine } from "../lib/types";

function Item({ line }: { line: ShopLine }) {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const open = (store: string) =>
    void useStore.getState().run("shop.open", line.catalog_id ? { component: line.catalog_id, store } : { id: projectId, part: line.part_ids[0], store });
  return (
    <Card as="li" className="flex flex-col p-3">
      <div className="relative">
        <PartPicture catalogId={line.catalog_id} className="w-full" />
        {line.quantity > 1 && <span className="absolute top-2 right-2 rounded-full bg-accent px-2.5 py-0.5 font-semibold text-accent-ink" aria-label={`${line.quantity} unidades`} title={`${line.quantity} unidades`}>× {line.quantity}</span>}
      </div>
      <h3 className="mt-3 text-[15px] leading-snug font-semibold">{line.name}</h3>
      {line.optional && (
        <p className="mt-0.5 flex items-center gap-1 text-[12px] font-semibold text-muted">
          <Plus size={14} aria-hidden="true" /> Opcional, no suma al total
        </p>
      )}
      {line.pinout_unverified && (
        <p className="mt-0.5 flex items-center gap-1 text-[12px] text-warn">
          <TriangleAlert size={14} aria-hidden="true" /> Pines sin verificar
        </p>
      )}
      {line.price_low !== null && line.price_high !== null ? (
        <p className="mt-1">
          <span className="font-display text-[19px] font-semibold">{priceRange(line.price_low, line.price_high)}</span>
          <span className="text-muted">{line.quantity > 1 ? " cada una" : ""}</span>
          {!line.price_seen_in_a_store && (
            <span className="mt-0.5 flex items-center gap-1 text-[12px] text-muted">
              <CircleHelp size={14} aria-hidden="true" /> Precio estimado
            </span>
          )}
        </p>
      ) : (
        <p className="mt-1 flex items-start gap-1.5 text-muted">
          {line.catalog_id || line.search ? <CircleHelp size={14} className="mt-[3px] shrink-0" aria-hidden="true" /> : <Hammer size={14} className="mt-[3px] shrink-0" aria-hidden="true" />}
          {line.catalog_id || line.search ? "Sin precio todavía" : `Hazla o búscala${line.size_mm ? `, unos ${line.size_mm.map((v) => Math.round(v)).join(" × ")} mm` : ""}`}
        </p>
      )}
      {line.description && <p className="mt-1 line-clamp-2 text-[12px] text-muted">{line.description}</p>}
      {line.stores.length > 0 && (
        <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
          {line.stores.map((s) => (
            <Button key={s.store} variant="secondary" className="!h-7 !px-2.5 text-[12px]" onClick={() => open(s.store)} title={s.price === null ? `Buscar en ${s.store}` : `Abrir en ${s.store}`}>
              <Store size={14} aria-hidden="true" />
              {s.store}
              {s.price !== null && <span className="text-muted">${s.price.toFixed(2)}</span>}
              <ExternalLink size={14} aria-hidden="true" />
            </Button>
          ))}
        </div>
      )}
    </Card>
  );
}

function MissingTool({ tool }: { tool: { id: string; name: string; instead: string } }) {
  return (
    <li className="flex flex-col rounded-3xl bg-raised p-3 shadow-float">
      <ToolPicture id={tool.id} className="aspect-[4/3] w-full rounded-2xl" />
      <h3 className="mt-3 text-[15px] leading-snug font-semibold">{tool.name}</h3>
      <p className="mt-1 line-clamp-3 text-[12.5px] text-muted">{tool.instead}</p>
      <div className="mt-auto pt-3">
        <ToolStores id={tool.id} name={tool.name} />
      </div>
    </li>
  );
}


const ideas: { text: string; icon: LucideIcon }[] = [
  { text: "¿Cuánto me va a costar?", icon: Wallet },
  { text: "¿Para qué sirve cada pieza?", icon: Puzzle },
  { text: "¿Puedo hacerlo más barato?", icon: PiggyBank },
];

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
      return [{ seq: e.seq, from: "advisor", text: `No pude responder esa pregunta${p.error ? ` (${p.error})` : ""}. Inténtalo de nuevo en un momento.` }];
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
    <aside aria-label="Asesor de compras" className="flex w-[360px] max-w-[42%] min-w-[280px] shrink-0 flex-col border-l border-line bg-raised">
      <div className="flex items-center gap-3 px-4 pt-3">
        <Pet role="economist" mood={busy ? "working" : messages.length ? "happy" : "idle"} size={76} />
        <div>
          <h2 className="flex items-center gap-2 text-[17px] font-semibold">
            <MessageCircle size={18} className="text-muted" aria-hidden="true" /> Asesor de compras
          </h2>
          <p className="text-muted">{busy ? "Pensando…" : "Pregunta por piezas y precios"}</p>
        </div>
      </div>
      <div ref={chat} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {messages.length === 0 && (
          <div className="flex flex-col items-start gap-2">
            {ideas.map((idea) => (
              <Button key={idea.text} variant="secondary" disabled={busy} onClick={() => void ask(idea.text)}>
                <idea.icon size={16} aria-hidden="true" />
                {idea.text}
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
            {streaming ? <Prose text={streaming} /> : <span className="flex items-center gap-1.5 text-muted"><Loader size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Revisando tu lista…</span>}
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
          aria-label="Preguntarle al asesor de compras"
          placeholder="Haz una pregunta"
          data-bare
          className="selectable field-sizing-content max-h-32 flex-1 resize-none bg-transparent py-1 outline-none placeholder:text-faint"
        />
        {busy ? (
          <Button variant="secondary" className="w-8 !px-0" onClick={() => void useStore.getState().run("shop.stop", { id: projectId }).then(() => useStore.getState().refresh())} aria-label="Detener la respuesta" title="Detener la respuesta">
            <Square size={14} fill="currentColor" aria-hidden="true" />
          </Button>
        ) : (
          <Button variant="primary" className="w-8 !px-0" disabled={!text.trim()} onClick={() => void ask(text)} aria-label="Enviar pregunta" title="Enviar">
            <ArrowUp size={16} aria-hidden="true" />
          </Button>
        )}
      </div>
    </aside>
  );
}

function Budget({ list }: { list: { total_low: number; total_high: number; budget_usd: number | null } }) {
  const budget = list.budget_usd!;
  const over = list.total_low > budget;
  const maybe = list.total_high > budget;
  const Icon = over ? toneIcon.danger : maybe ? toneIcon.warn : toneIcon.ok;
  return (
    <p className={`mt-1 flex items-center gap-2 font-semibold ${over ? "text-danger" : maybe ? "text-warn" : "text-ok"}`}>
      <Icon size={16} aria-hidden="true" />
      {over ? `Te pasas del presupuesto de $${budget}` : maybe ? `Podrías pasarte del presupuesto de $${budget}` : `Dentro del presupuesto de $${budget}`}
    </p>
  );
}

export default function Shop() {
  const list = useShoppingList();
  const buy = list?.lines.filter((l) => l.catalog_id || l.search) ?? [];
  const make = list?.lines.filter((l) => !l.catalog_id && !l.search) ?? [];
  const tools = useStore((s) => s.snapshot!.missingTools).filter((t) => hasToolLink(t.id));
  return (
    <div className="flex h-full">
      <div className="board min-w-0 flex-1 overflow-y-auto p-5">
        {!list ? (
          <div aria-busy="true" aria-label="Armando tu lista" className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-64 !rounded-3xl" />)}</div>
        ) : list.lines.length === 0 && tools.length === 0 ? (
          <EmptyState icon={ShoppingBag} title="Aún no hay nada que comprar">Las piezas aparecen aquí a medida que tu equipo las agrega.</EmptyState>
        ) : (
          <>
            {list.total_high > 0 && (
              <header className="mb-6">
                <h1 className="flex items-center gap-2.5 text-[28px] leading-tight font-semibold">
                  <Wallet size={22} className="text-muted" aria-hidden="true" />
                  {priceRange(list.total_low, list.total_high)}
                </h1>
                {list.budget_usd !== null && <Budget list={list} />}
                {list.optional_high > 0 && (
                  <p className="mt-1 flex items-center gap-2">
                    <Plus size={16} className="text-muted" aria-hidden="true" /> Con barniz, {priceRange(list.optional_low, list.optional_high)} más
                  </p>
                )}
                <p className="mt-1 flex max-w-xl items-start gap-2 text-muted">
                  <CalendarCheck size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>
                    Solo lo necesario para armarlo, sin envío ni impuestos.
                    {list.prices_checked_on && ` Precios del ${list.prices_checked_on}: confirma en la tienda.`}
                    {list.parts_without_price > 0 && ` ${list.parts_without_price === 1 ? "1 pieza sin precio." : `${list.parts_without_price} piezas sin precio.`}`}
                  </span>
                </p>
              </header>
            )}
            {buy.length > 0 && <SectionHeader icon={ShoppingBag} title="Para comprar" hint={`${buy.length} ${buy.length === 1 ? "producto" : "productos"}`} />}
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">
              {buy.map((line) => (
                <Item key={line.catalog_id ?? line.part_ids[0]} line={line} />
              ))}
            </ul>
            {make.length > 0 && (
              <>
                <div className="mt-8"><SectionHeader icon={Hammer} title="Para hacer o buscar" hint="No tienen tienda fija" /></div>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">
                  {make.map((line) => (
                    <Item key={line.catalog_id ?? line.part_ids[0]} line={line} />
                  ))}
                </ul>
              </>
            )}
            {tools.length > 0 && (
              <>
                <h2 className="mt-6 mb-3 text-[17px] font-semibold">Herramientas que te faltan</h2>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">
                  {tools.map((tool) => (
                    <MissingTool key={tool.id} tool={tool} />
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
