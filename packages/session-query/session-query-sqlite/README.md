---
description: "Concrete ctx.sessionQuery provider backed by a disposable SQLite FTS5 read model over live and persisted sessions."
kind: "package-reference"
---

# @game-agent/session-query-sqlite

English | [中文](README.zh.md)

## Summary

`@game-agent/session-query-sqlite` implements the `ctx.sessionQuery` service with a disposable SQLite FTS5 full-text index across live and persisted sessions. Choose this package whenever mounting `ctx.sessionQuery` in a Node.js deployment: set `openAt: 'startup'` or `'first-search'` to enable `searchSessions` and `searchEvents`, or set `openAt: 'never'` (used by `@game-agent/base`) to keep exact reads, titles, and lineage traces active without opening SQLite. Incompatible index versions reset automatically in place while foreign databases fail loudly before any write.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Mount `@game-agent/session-query-sqlite` as the `ctx.sessionQuery` provider in your profile composition (`game-agent.patch.yml`) or kernel context.

### When to choose it

Mount `@game-agent/session-query-sqlite` for any profile using `ctx.sessionQuery`, including web sidebars, subagent session forks, and session export. Use `openAt: 'never'` with `path: ':memory:'` when full-text content search is not needed, or supply a dedicated file `path` and `openAt: 'first-search'` / `'startup'` to retain a disposable FTS5 index.

### Minimal configuration

Profile mount matching `@game-agent/base` (full-text search disabled by default) or an enabled disk index:

```yaml
- id: session-query-sqlite
  name: '@game-agent/session-query-sqlite'
  config:
    path: ':memory:'
    openAt: never
```

Configuration fields validated by `SqliteSessionQueryEngine.Config` and `resolveConfig` in [`src/index.ts`](src/index.ts):

| Field | Type | Default | Constraints & Semantics |
|---|---|---|---|
| `path` | `string` | Required | Non-blank database path or `':memory:'`; creates missing POSIX dirs `0o700` and files `0o600` |
| `openAt` | `'startup' \| 'first-search' \| 'never'` | `'startup'` | Opening phase; `'never'` skips `node:sqlite` and fails search calls with `SESSION_QUERY_SEARCH_DISABLED` |
| `journalMode` | `'wal' \| 'delete' \| 'truncate' \| 'persist'` | `'wal'` | SQLite journal mode applied only after validating application id and derived tables |
| `defaultLimit` | `number` | `20` | Integer `1..maxLimit`; page size when a search omits `limit` |
| `maxLimit` | `number` | `100` | Integer `1..Number.MAX_SAFE_INTEGER - 1`; maximum accepted page size (`>= defaultLimit`) |
| `snippetChars` | `number` | `240` | Integer `>= 1`; max Unicode code points in `SessionEventSearchHit.snippet` |
| `readWindowMax` | `number` | `50` | Inherited integer `>= 0`; max `before`/`after` window in `readEvent` |
| `persistedReadConcurrency` | `number` | `4` | Inherited safe integer `>= 1`; concurrent cold reads in `readTitleSnapshots` |
| `preparedSessionCacheSize` | `number` | `5` | Inherited safe integer `>= 1`; unpinned cold observations retained by `observeSession` |

`Context` also exposes optional `ctx.launcherSessionQueryPath` (`SESSION_QUERY_SQLITE_PATH_KEY = 'launcherSessionQueryPath'`) for launcher-owned index paths.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the SQLite provider isolates foreign databases, reconciles live and persisted sessions, and ranks FTS5 results; configuration and modes are covered in [Use this package](#use-this-package).

### Design concept

`openSearchDatabase` checks `PRAGMA application_id` (`0x44534851`), `PRAGMA user_version` (`8`), and existing table names against the allowed derived tables before running any mutating pragma; schema mismatches reset only recognized derived tables, while foreign or canonical databases throw. Persistent tables (`persisted_sessions`, FTS5 `persisted_docs`) store durable logs keyed by revision, and connection-local `temp.live_sessions` / `temp.live_docs` store live sessions keyed by SHA-256 fingerprint, shadowing persisted rows of the same session id at query time. Search calls run sequentially through `_serialized`: `_reconcile` runs a two-attempt stability check (`STABLE_OBSERVATION_ATTEMPTS = 2`) over `ctx.sessionPersistence` and `ctx.sessions`, updates changed generations inside `BEGIN IMMEDIATE ... COMMIT`, quotes queries with `quoteFtsData` as inert `unicode61` phrases, strips `\0` and reserved highlight markers (`\uFDD0`, `\uFDD1`), enforces `SQLITE_FTS5_OUTER_PREDICATE_LIMIT` (`14`) and `SQLITE_PORTABLE_VARIABLE_LIMIT` (`32_766`), ranks matches by `(match_count DESC, document_length ASC, time DESC, seq DESC)`, and binds base64url pagination cursors to the instance UUID, request fingerprint, and generation.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SqliteSessionQueryEngine` service, `Config`, `_reconcile`, search execution, and cursor encoding |
| [`src/schema.ts`](src/schema.ts) | `openSearchDatabase`, `SESSION_QUERY_SQLITE_APPLICATION_ID`, `SESSION_QUERY_SQLITE_SCHEMA_VERSION`, and schema reset |
| [`src/query.ts`](src/query.ts) | Request normalization, `quoteFtsData`, `sanitizeFtsText`, parameterized SQL builders, and `makeSnippet` |
| [`locale/en.json`](locale/en.json) | English plugin metadata title (`session-query-sqlite`) |
| [`locale/zh.json`](locale/zh.json) | Chinese plugin metadata title |
| [`tests/sqlite.spec.ts`](tests/sqlite.spec.ts) | Integration tests for indexing, live shadowing, `openAt`, cursors, and safety checks |
| [`tests/query.spec.ts`](tests/query.spec.ts) | Unit tests for query normalization, filter limits, escaping, and snippet construction |
| [`tests/load-path.e2e.ts`](tests/load-path.e2e.ts) | End-to-end launcher path and service wiring verification |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [session-query/ package group](../README.md) — overview of the query seam, SQLite provider, and listing tools.
- [@game-agent/session-query](../session-query/README.md) — inherited `SessionQueryEngine` methods, filters, and observation leases.
- [@game-agent/tool-session-list](../tool-session-list/README.md) — model listing tools backed by `ctx.sessionQuery`.
- [@game-agent/base](../../bundle/base/README.md) — default `openAt: never` profile configuration.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-query-sqlite` provides the `ctx.sessionQuery` storage and search backend without registering model tools, prompts, or conversation messages directly.

#### KV Cache effect

This package never modifies model prompts, tool schemas, or message history, so it has no effect on KV Cache behavior.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Current implementation limits verified from source and tests:

- Uses SQLite FTS5 `unicode61` tokenization with literal phrase quoting (`quoteFtsData`), so unsegmented CJK substrings and raw FTS5 query operators (`AND`, `OR`, `NEAR`) are treated as literal phrase tokens rather than search syntax.
- Limits outer SQL filter predicates to `SQLITE_FTS5_OUTER_PREDICATE_LIMIT` (`14`) and bindings to `SQLITE_PORTABLE_VARIABLE_LIMIT` (`32_766`), and relies on `LIMIT ? OFFSET ?` over generation-pinned cursors that fail with `SESSION_QUERY_STALE_CURSOR` when the indexed corpus changes.
- Retries concurrent live/persisted observation drift at most once (`STABLE_OBSERVATION_ATTEMPTS = 2`) before rejecting with `SESSION_QUERY_PERSISTENCE_FAILED`.
- Requires Node.js built-in `node:sqlite` whenever `openAt` is `'startup'` or `'first-search'`, and serializes all reconciliation and search queries through one queue per service instance.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
