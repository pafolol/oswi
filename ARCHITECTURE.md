# Architecture

```
React UI ──rpc / updates──▶ oswi-runtime ──▶ oswi-storage ──▶ PostgreSQL
(Tauri or dev server)          │
                               ├─▶ oswi-providers ──▶ claude / codex processes
                               │                              │
                               └─▶ oswi-mcp ◀──── tool calls ─┘
                                      │
                                      └─▶ Product Graph patches ──▶ events ──▶ UI
```

| Crate | Responsibility |
|---|---|
| `oswi-catalog` | Component definitions, loaded from `assets/catalog/components.json` |
| `oswi-core` | Product Graph, validated patches, events, tasks, agent roles |
| `oswi-electronics` | Deterministic electrical rule checks |
| `oswi-storage` | Managed PostgreSQL, migrations, event log |
| `oswi-providers` | Claude Code and Codex process adapters, and the cloud agent loop (Anthropic Messages API, OpenAI-compatible chat) with Keychain-backed secrets |
| `oswi-mcp` | The tools agents use, scoped by role and session |
| `oswi-runtime` | Orchestration, request dispatch, development server |
| `apps/desktop` | React frontend and Tauri shell |

## Flow of a request

1. The user describes a product. The Chief Engineer agent records requirements and creates tasks with dependencies.
2. In collaborative mode the plan waits for approval.
3. The scheduler runs ready tasks, at most three at a time, each in its own agent session with a 15 minute limit and one retry.
4. Agents change the product only through MCP tools. Each change is a patch applied in a transaction, which writes a new revision and its events.
5. When all tasks finish, electrical checks run. Errors create one correction task.

## Security boundaries

- Claude Code runs with no built-in tools. Codex runs with its shell and other capability features disabled and a read-only sandbox. Agents reach project state only through OSWI tools.
- The MCP server listens on loopback, requires a per-session token that is revoked when the session ends, and rejects requests that carry a browser origin.
- Each role can call only its own tools, checked on the server.
- Agent processes receive a minimal environment and are killed as a process group.
- PostgreSQL does not listen on TCP. Its socket directory is readable only by the user.
- The development server is for local development only. It binds to loopback and requires a token.

- Cloud engine (Ajustes, "Nube"): the loop runs the same role-scoped tools in-process for exactly one session and role, so no MCP token is minted. API keys live only in the macOS Keychain, are read inside the Rust backend when a request is made, and the interface only sees whether one is set and its last 4 characters. Requests go over https (http only to this computer) and redirects are never followed.
- Every agent run is recorded in `model_runs` (model, role, duration, tokens when the provider reported them, tool calls, retries, outcome, later goal-check result) and aggregated by `runs.stats`.

These are application-level controls, not an operating system sandbox around the agent processes.
