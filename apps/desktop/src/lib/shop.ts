import { useEffect, useState } from "react";
import { rpc } from "./transport";
import { useStore } from "./store";
import type { ShoppingList } from "./types";

const pictures = import.meta.glob<string>("../assets/parts/*.webp", { query: "?url", import: "default", eager: true });

export const picture = (catalogId: string | null): string | undefined => (catalogId ? pictures[`../assets/parts/${catalogId}.webp`] : undefined);

const toolPictures = import.meta.glob<string>("../assets/tools/*.webp", { query: "?url", import: "default", eager: true });

/** Photo of a workshop tool, or undefined when there is none yet. */
export const toolPicture = (id: string): string | undefined => toolPictures[`../assets/tools/${id}.webp`];

export function useShoppingList(): ShoppingList | null {
  const id = useStore((s) => s.activeId);
  const parts = useStore((s) => s.snapshot!.graph.parts);
  const [list, setList] = useState<ShoppingList | null>(null);
  const signature = parts.map((p) => p.id).join();
  useEffect(() => {
    let current = true;
    rpc<ShoppingList>("shop.list", { id })
      .then((result) => current && setList(result))
      .catch((error) => useStore.setState({ error: String(error instanceof Error ? error.message : error) }));
    return () => {
      current = false;
    };
  }, [id, signature]);
  return list;
}

const dollars = (value: number) => (value < 10 ? `$${value.toFixed(2).replace(/\.00$/, "")}` : `$${Math.round(value)}`);

export const priceRange = (low: number, high: number) => (dollars(low) === dollars(high) ? `Unos ${dollars(low)}` : `${dollars(low)} – ${dollars(high)}`);

/** Opens a store search for a workshop tool (an id from `missingTools`) in the user's browser. */
export const openToolLink = (tool: string, store: string): Promise<boolean> => useStore.getState().run("shop.open", { tool, store });

/** Tools and the 3D printer have a store search; "store_cuts" is a service, not something to buy. */
export const hasToolLink = (id: string): boolean => id !== "store_cuts";
