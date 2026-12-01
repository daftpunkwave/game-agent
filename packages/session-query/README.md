---
description: "The session-query package group: unified session read/trace/search contract, SQLite FTS5 provider, and read-only listing tools."
kind: "package-group"
---

# session-query/ — Session Query, Search, and Listing

English | [中文](README.zh.md)

## Summary

The `session-query/` package group exposes live-preferred read, trace, filter, and full-text search operations over both active and persisted sessions without activating cold logs into `ctx.sessions`. `@game-agent/session-query` defines the `ctx.sessionQuery` service contract and backend-independent reads, `@game-agent/session-query-sqlite` supplies a disposable SQLite FTS5 search backend, and `@game-agent/tool-session-list` registers read-only workspace and session listing tools for models.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

`packages/session-query/` follows a seam-plus-provider-plus-tool split:

| Package | Role | Key Exports / Surface |
|---|---|---|
| [`session-query/`](session-query/README.md) | Service Definition (`ctx.sessionQuery`) with concrete reads, traces, filters, and observation leases | `SessionQueryEngine`, `SessionQueryError`, `SessionObservation` |
| [`session-query-sqlite/`](session-query-sqlite/README.md) | Concrete `ctx.sessionQuery` backend adding SQLite FTS5 full-text search | `SqliteSessionQueryEngine`, `Config`, `OpenAt` |
| [`tool-session-list/`](tool-session-list/README.md) | Opt-in model tool plugin for header-only workspace and session metadata | `list_workspace`, `list_session`, `apply` |

<a id="related-documentation"></a>
## Related documentation

- [Session subsystem](../../docs/subsystems/session.md) — persistence seams, projection caching, format migrations, and session search.
- [@game-agent/session](../core/session/README.md) — append-only session event log and surface folding model.
- [@game-agent/session-persistence](../session/session-persistence/README.md) — handle-based durable storage consumed for cold reads.

<a id="dev-note"></a>
## Dev Note

None.
