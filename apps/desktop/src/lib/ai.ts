import { useCallback, useEffect, useState } from "react";
import { rpc } from "./transport";
import type { ProviderKind, ProviderStatus } from "./types";

export type CloudKind = Exclude<ProviderKind, "claude_code" | "codex">;

export interface RoleChoice {
  provider: ProviderKind;
  model: string | null;
}

export interface AiSettings {
  engine: "local" | "cloud";
  localProvider: "claude_code" | "codex";
  localModel: string | null;
  cloudProvider: CloudKind;
  cloudModels: Record<string, string>;
  customBaseUrl: string | null;
  roleModels: Record<string, RoleChoice>;
}

export interface CloudProvider {
  kind: CloudKind;
  name: string;
  models: string[];
  keyHint: string;
  needsAddress: boolean;
  keyOptional: boolean;
  /** Never the key itself: only whether one is saved and its last 4 characters. */
  key: { configured: boolean; last4: string | null };
}

export interface AiStatus {
  settings: AiSettings;
  secureStorage: boolean;
  local: ProviderStatus[];
  cloud: CloudProvider[];
  ready: boolean;
  message: string | null;
  default: { provider: ProviderKind; model: string | null };
}

export interface RunStat {
  provider: ProviderKind;
  model: string | null;
  role: string | null;
  runs: number;
  completed: number;
  failed: number;
  cancelled: number;
  avgSeconds: number;
  runsWithTokens: number;
  inputTokens: number | null;
  outputTokens: number | null;
  toolCalls: number;
  retries: number;
  goalChecked: number;
  goalMet: number;
}

export interface RunStats {
  byModel: RunStat[];
  byRole: RunStat[];
}

export interface ConnectionResult {
  ok: boolean;
  message?: string;
  ms?: number;
  inputTokens?: number | null;
  outputTokens?: number | null;
  model?: string;
}

export const providerLabel: Record<ProviderKind, string> = {
  claude_code: "Claude Code",
  codex: "Codex",
  anthropic: "Anthropic",
  open_ai: "OpenAI",
  open_router: "OpenRouter",
  open_ai_compatible: "Servidor compatible",
};

export function useAiStatus() {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setStatus(await rpc<AiStatus>("ai.status"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { status, error, reload };
}
