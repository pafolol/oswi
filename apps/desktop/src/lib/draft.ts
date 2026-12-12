import { useSyncExternalStore } from "react";

/** Text waiting in the chat box. Other views fill it in; the person reads it, edits it and sends it. Nothing here sends. */
let pending: { text: string; at: number } | null = null;
const listeners = new Set<() => void>();

export function prefill(text: string) {
  pending = { text, at: Date.now() };
  listeners.forEach((l) => l());
}

export function takeDraft() {
  const taken = pending;
  pending = null;
  return taken;
}

export function usePendingDraft() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => pending,
  );
}
