# 2. Use the installed agent harnesses

Status: accepted

OSWI drives the user's own Claude Code and Codex installations and their existing sign-in. It does not read credential stores or implement its own agent loop.

- Claude Code: `-p` with `stream-json` input and output; permission requests arrive as `control_request` messages through `--permission-prompt-tool stdio`; follow-ups use `--resume`.
- Codex: `codex app-server`, JSON-RPC over stdio; `initialize`, `thread/start` or `thread/resume`, `turn/start`.

Both protocols were checked against Claude Code 2.1.345 and Codex 0.172.0 on this machine. Codex bindings can be regenerated with `codex app-server generate-ts`.

Disabling Codex MCP servers has to be computed with the same feature flags the session uses: overriding a server that only exists because of a disabled plugin makes the configuration invalid.
