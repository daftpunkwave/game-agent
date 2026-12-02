---
description: "Model-facing session_search, session_event_search, session_trace, session_event_trace, and session_event_read tools over ctx.sessionQuery, authorized by the caller session's workspace."
kind: "package-reference"
---

# @game-agent/tool-session-query

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-session-query` registers five model-facing tools over `ctx.sessionQuery`: `session_search` finds earlier sessions, `session_event_search` searches the events of one session, and `session_trace`, `session_event_trace`, and `session_event_read` read session lineage, event relationships, and full events. Any target other than the caller's own session must carry the same `cwd` in its session header as the caller's session; sessions outside that workspace are left out or shown only as redacted markers. Choose it when an agent should recall earlier work in its workspace.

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

Mount the plugin in an agent composition that provides `ctx.tools`, `ctx.systemPrompt`, `ctx.sessionQuery`, and `ctx.agents`. The two search tools need a `ctx.sessionQuery` provider with full-text search enabled, such as [`@game-agent/session-query-sqlite`](../../session-query/session-query-sqlite/README.md) with `openAt` set to `'startup'` or `'first-search'`.

### When to choose it

Choose `@game-agent/tool-session-query` when the model should find and cite earlier sessions of the same workspace, follow their parent and child sessions, or read exact event data. [`@game-agent/experimental-session-search`](../session-search/README.md) mounts it together with an in-memory SQLite index as a profile layer. For header-only listing of workspaces and sessions without full-text search, use [`@game-agent/tool-session-list`](../../session-query/tool-session-list/README.md) instead.

### Minimal configuration

```yaml
- id: tool-session-query
  name: '@game-agent/tool-session-query'
```

| Field | Type | Default | Description |
|---|---|---|---|
| `maxSearchResults` | `number` | `100` | Maximum authorized hits one search call returns; must be a positive safe integer |
| `searchTimeoutMs` | `number` | `30000` | Tool timeout in milliseconds for `session_search` and `session_event_search`; must be an integer from `1` to `2147483647` |

[`src/index.ts`](src/index.ts) defines `Config`, the five tool definitions, and `apply()`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how calls are authorized, paged, and rendered; the observable contract is covered in [Use this package](#use-this-package) and [Model Experience](#model-experience).

### Design concept

`apply()` validates the config, adds the `tool:session-query` system prompt section, and registers the five tools with `ctx.tools.register(defineTool(...))`. Every call requires an agent-bound caller and fails with `SESSION_QUERY_TOOL_MISSING_AGENT` otherwise; an omitted `session_id` targets the caller's own session. The two search tools use `searchTimeoutMs` as their tool timeout and are not marked concurrency-safe; the trace and read tools are concurrency-safe and set no timeout.

Authorization compares session headers: the caller's own session is always readable, and any other session is readable only when the caller's header has a `cwd` and the target's `cwd` equals it. A direct target other than the caller's own session is pre-authorized with `ctx.sessionQuery.filterSessions` before any read, and every returned observation is checked again, so a target whose observed header no longer matches fails with `SESSION_QUERY_TOOL_UNAUTHORIZED`. `session_search` always adds a `cwd` filter, drops the caller's own session from the hits, and keeps only authorized ids from `parent_session_ids`; when no parent value remains it returns an empty result without searching, so hidden and nonexistent parents look the same. `session_trace` stops the ancestor list at the first unauthorized session and replaces each unauthorized descendant subtree with one marker, without revealing hidden ids.

Searches drain provider pages internally until `maxSearchResults` authorized hits are collected, so the model never handles a cursor. A provider that repeats a continuation cursor fails the call with `SESSION_QUERY_INVALID_CURSOR`, and a stale cursor surfaces as `SESSION_QUERY_STALE_CURSOR` without a transparent restart. For the current session, `session_event_search` caps the sequence range below the start of the latest step, so the step making the call is excluded.

Every `ctx.sessionQuery` call passes through `serviceBoundary.call`, which logs the full error chain with `ctx.logger.warn` and returns a fixed model-safe message and code; unknown failures become `SESSION_QUERY_TOOL_FAILED`. Caller cancellation takes precedence over service errors. A failed title read keeps the base result and annotates the title instead.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, `Config`, the system prompt section, and the five tool registrations |
| [`src/input.ts`](src/input.ts) | Parameter schemas, query normalization, and session and event filter construction |
| [`src/operations.ts`](src/operations.ts) | Per-tool execution and internal page draining |
| [`src/workspace-access.ts`](src/workspace-access.ts) | Caller identity, `cwd` authorization, title reads, and lineage redaction |
| [`src/service-boundary.ts`](src/service-boundary.ts) | Error containment and model-safe error translation |
| [`src/presentation.ts`](src/presentation.ts) | Text rendering of results and call-card presenters |
| [`tests/tool-session-query.spec.ts`](tests/tool-session-query.spec.ts) | Registration, input validation, authorization, paging, and rendering tests |
| [`tests/sqlite-integration.spec.ts`](tests/sqlite-integration.spec.ts) | End-to-end searches against the SQLite provider |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/experimental/`](../README.md) — group overview of the opt-in experimental plugins.
- [`@game-agent/experimental-session-search`](../session-search/README.md) — profile layer that mounts this plugin with an in-memory SQLite index.
- [`@game-agent/session-query`](../../session-query/session-query/README.md) — the `ctx.sessionQuery` contract the tools call.
- [`@game-agent/session-query-sqlite`](../../session-query/session-query-sqlite/README.md) — SQLite FTS5 provider that enables the search tools.
- [`@game-agent/tools`](../../core/tools/README.md) — registry and execution pipeline the tools run through.

-----

<a id="model-experience"></a>
## Model Experience

While mounted, the plugin adds the `tool:session-query` system prompt section, which tells the model to use `session_search` or `session_event_search` to find earlier work, notes that results are cursor-free and workspace-scoped, and suggests following a hit with `session_trace`, `session_event_trace`, or `session_event_read`. Session titles render as `untitled` when absent and gain `(title unavailable: <code>)` when the title read fails. Failures reach the model as a fixed message and error code, never as the underlying diagnostic.

### `session_search`

#### What the model sees

The schema `session_search({ query, session_ids?, created_at_from?, created_at_to?, parent_session_ids?, include_root_sessions?, availability?, event_seq_from?, event_seq_to?, event_time_from?, event_time_to?, event_types?, event_surfaces? })`, whose description says it searches prior sessions in the caller workspace and returns the strongest matching event from each session. Time bounds are inclusive ISO 8601 timestamps with `Z` or a numeric offset, `availability` takes `live` or `persisted`, `event_surfaces` takes `current`, `shadowed`, or `log-only`, and supplied arrays must not be empty. The result starts with `Session search results (<n>):` and lists one block per session with its id, title, `Created`, `Parent` (`root`, the parent id, or `[outside workspace]`), `Availability`, `Best match` (seq, type, surface, time), and `Snippet`. No hits render `No prior session matches found.`, and a capped result ends with `Result cap reached. Narrow the query or add filters to find additional matches.`

#### Token effect

The largest of the five schemas, with thirteen parameters, in every request while mounted; each result costs six short lines per session, up to `maxSearchResults` sessions.

#### KV Cache effect

The schema is fixed while the plugin is mounted, so it stays in the stable request prefix; results are appended as ordinary tool results.

### `session_event_search`

#### What the model sees

The schema `session_event_search({ session_id?, query, seq_from?, seq_to?, time_from?, time_to?, event_types?, surfaces? })`, whose description says it searches prior events in one authorized session and, for the current session, excludes the step performing the call. The result starts with `Session <id> — <title>`, then `Event search results (<n>):` with one `seq | type | surface | time` line and one `Snippet` line per hit, or `No prior event matches found.`; a capped result ends with the same cap notice as `session_search`.

#### Token effect

One mid-sized schema in every request while mounted; each hit costs two short lines, up to `maxSearchResults` hits.

#### KV Cache effect

The schema is fixed while the plugin is mounted, so it stays in the stable request prefix.

### `session_trace`

#### What the model sees

The schema `session_trace({ session_id? })`, described as reading the authorized lineage around one session. The result shows the target's id, title, `Created`, and `Availability`, then `Ancestors (nearest first):` and `Descendants:` as an indented tree. `- none (target is a root session)` marks a root, `- [outside workspace boundary]` marks where the ancestor chain leaves the workspace or is incomplete, and `- [outside workspace subtree]` replaces each hidden descendant subtree.

#### Token effect

One small schema in every request while mounted; the result costs one line per visible ancestor and descendant.

#### KV Cache effect

The schema is fixed while the plugin is mounted, so it stays in the stable request prefix.

### `session_event_trace`

#### What the model sees

The schema `session_event_trace({ session_id?, seq })`, described as reading every direct replacement and source-citation relationship of one event. The result lists the target event (`seq | type | surface | time`), `Replaced by`, `Replacement chain`, `Events replaced by target`, `Events cited directly as sources`, and `Direct derived events`, with `none` for empty entries.

#### Token effect

One small schema in every request while mounted; the result is seven short lines plus the listed sequence numbers.

#### KV Cache effect

The schema is fixed while the plugin is mounted, so it stays in the stable request prefix.

### `session_event_read`

#### What the model sees

The schema `session_event_read({ session_id?, seq, before?, after? })`, described as reading one full unabridged event with optional neighboring raw-event summaries. The result shows `Target event seq <n>:` followed by the whole event as pretty-printed JSON in a fenced block, then optional `Before:` and `After:` lists with one `seq | type | time` line per neighbor and its semantic text indented below, or `(no semantic text)`.

#### Token effect

One small schema in every request while mounted; the result size follows the target event, which is never abridged, plus the requested neighbors' text.

#### KV Cache effect

The schema is fixed while the plugin is mounted, so it stays in the stable request prefix.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current behavior verified in [`src/operations.ts`](src/operations.ts) and [`src/workspace-access.ts`](src/workspace-access.ts):

- Authorization is an exact `cwd` match between session headers; sessions recorded under another directory stay invisible.
- A caller session without a `cwd` can read only itself, and `session_search` fails with `SESSION_QUERY_TOOL_UNAUTHORIZED`.
- Both search tools fail with `SESSION_QUERY_SEARCH_DISABLED` when the `ctx.sessionQuery` provider has full-text search disabled, for example `@game-agent/session-query-sqlite` with `openAt: 'never'`; the trace and read tools keep working.
- Results stop at `maxSearchResults` with no continuation; the model must narrow the query or add filters to see more.
- A stale provider cursor fails the call with `SESSION_QUERY_STALE_CURSOR`, and the model must retry the whole search.
- `session_event_read` returns the target event unabridged, so a large event produces a large tool result; this package applies no size limit.
- No shipped bundle mounts this plugin directly; `@game-agent/experimental-session-search` mounts it in its profile layer.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
