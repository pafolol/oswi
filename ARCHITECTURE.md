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
| `oswi-providers` | Claude Code and Codex process adapters |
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

These are application-level controls, not an operating system sandbox around the agent processes.
