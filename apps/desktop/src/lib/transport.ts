import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Update } from "./types";

const devUrl = import.meta.env.VITE_OSWI_DEV_URL as string | undefined;
const devToken = import.meta.env.VITE_OSWI_DEV_TOKEN as string | undefined;

export const isDesktop = isTauri();

export async function rpc<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
  if (isDesktop) return invoke<T>("rpc", { method, params });
  if (!devUrl || !devToken) throw new Error("The OSWI backend is not connected. Open the desktop app.");
  const response = await fetch(`${devUrl}/rpc`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-oswi-token": devToken },
    body: JSON.stringify({ method, params }),
  }).catch(() => {
    throw new Error("The OSWI backend is not running.");
  });
  if (!response.ok) throw new Error(`The backend refused the request (${response.status}).`);
  const body = await response.json();
  if (body.error) throw new Error(body.error);
  return body.result as T;
}

export function subscribe(onUpdate: (update: Update) => void): () => void {
  if (isDesktop) {
    const unlisten = listen<Update>("oswi://update", (event) => onUpdate(event.payload));
    return () => void unlisten.then((stop) => stop());
  }
  if (!devUrl || !devToken) return () => {};
  const source = new EventSource(`${devUrl}/events?token=${encodeURIComponent(devToken)}`);
  source.onmessage = (message) => onUpdate(JSON.parse(message.data));
  let dropped = false;
  source.onerror = () => {
    dropped = true;
  };
  source.onopen = () => {
    if (dropped) onUpdate({ kind: "resync" });
    dropped = false;
  };
  return () => source.close();
}
