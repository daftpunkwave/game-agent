---
description: "Opt-in read-only list_workspace and list_session model tools powered by header-only and projection-cache metadata."
kind: "package-reference"
---

# @game-agent/tool-session-list

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-session-list` registers two read-only, concurrency-safe model tools—`list_workspace` and `list_session`—so an agent can inspect registered workspaces and non-subagent sessions without activating cold sessions or reading full event logs. `list_workspace` paginates `ctx.workspaceRegistry.list()` in registry order, while `list_session` filters by optional `workspace_id` and `archived` flags and sorts by latest human prompt time or creation time. Missing cold projection metadata yields `title: null` rather than scanning disk logs.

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

Mount `@game-agent/tool-session-list` when you want models to discover workspace IDs and past non-subagent sessions cleanly in-process.

### When to choose it

Choose `@game-agent/tool-session-list` when a runtime mounts `tools`, `sessions`, `sessionQuery`, `workspaceRegistry`, and `sessionProjections` and needs lightweight paginated session discovery. Do not mount it if sessions should remain hidden across workspaces or when full-text message content search is required.

### Minimal configuration

This plugin declares `name = 'tool-session-list'`, `inject = ['tools', 'sessions', 'sessionQuery', 'workspaceRegistry', 'sessionProjections']`, and requires no `Config` fields:

```yaml
- id: tool-session-list
  name: '@game-agent/tool-session-list'
```

Pagination defaults (`DEFAULT_PAGE_LIMIT = 20`, `MAX_PAGE_LIMIT = 100`) and selection helpers live in [`src/list.ts`](src/list.ts) and [`src/index.ts`](src/index.ts).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how `list_workspace` and `list_session` gather metadata without waking persisted logs; tool setup and pagination defaults are in [Use this package](#use-this-package).

### Design concept

`resolvePage` validates `limit` (`1..100`, default `20`) and `offset` (`>= 0`, default `0`) up front via `ToolArgsError`. `listWorkspaces` slices `ctx.workspaceRegistry.list()` directly and maps `{ workspace_id, title, path, created_at, updated_at }`. `listSessions` selects headers from `workspace.getSessionHeaders()` when `workspace_id` is supplied (throwing `ToolArgsError` if unregistered) or enumerates `ctx.sessionQuery.listSessions(signal)` across the logical corpus. It skips `header.origin === 'subagent'`, filters by `ctx.workspaceRegistry.archivedSessionIds` against `archived ?? false`, reads `title` and `lastPromptAt` from `ctx.sessionProjections` and `ctx.sessionQuery.getListMetadata` for live sessions or `ctx.get('sessionProjectionCache')` (`cachedSnapshot` / `cachedPredecessorTitle`) for cold sessions, sorts descending by `Math.max(header.createdAt, lastPromptAt ?? 0)` then ascending code-unit `session_id`, and returns ISO 8601 timestamps.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry registering `list_workspace` and `list_session` on `ctx.tools` |
| [`src/list.ts`](src/list.ts) | `resolvePage`, `listWorkspaces`, `listSessions`, and cache/live metadata lookup |
| [`locale/en.json`](locale/en.json) | English plugin metadata title and description |
| [`locale/zh.json`](locale/zh.json) | Chinese plugin metadata title and description |
| [`tests/tool-session-list.spec.ts`](tests/tool-session-list.spec.ts) | Tool execution tests covering pagination, workspace scoping, subagent exclusion, and cold cache lookups |
| [`tests/fixtures/session-list-seed.ts`](tests/fixtures/session-list-seed.ts) | Shared fixture builder for seeded workspaces and sessions |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [session-query/ package group](../README.md) — overview of session query and listing packages.
- [@game-agent/session-query](../session-query/README.md) — `listSessions` and `getListMetadata` contract used by `list_session`.
- [@game-agent/workspace](../../workspace/workspace/README.md) — `ctx.workspaceRegistry` workspace membership and archive state.
- [@game-agent/session-projection-cache](../../session/session-projection-cache/README.md) — cached cold-session `title` and `sessionListMetadata` provider.

-----

<a id="model-experience"></a>
## Model Experience

### `list_workspace`

#### What the model sees

The model receives a concurrency-safe tool taking `{ limit?, offset? }` (`limit` 1–100, default 20; `offset` default 0) and returning a JSON array of `{ workspace_id, title, path, created_at, updated_at }` objects.

#### Token effect

Adds one tool definition (~90 tokens) plus one JSON object per returned workspace entry (~45–65 tokens per row, bounded by `limit`).

#### KV Cache effect

Registers a static tool schema on `ctx.tools`; keeping this plugin consistently mounted preserves the tool-definition prompt prefix across turns.

### `list_session`

#### What the model sees

The model receives a concurrency-safe tool taking `{ workspace_id?, archived?, limit?, offset? }` and returning a JSON array of `{ session_id, title, created_at, updated_at }` objects (with `title: null` when unavailable), excluding subagent sessions.

#### Token effect

Adds one tool definition (~140 tokens) plus ~35–55 tokens per returned session row, bounded by `limit` (default 20, max 100).

#### KV Cache effect

Registers a static tool schema on `ctx.tools`; mounting or unmounting the plugin changes the tool prefix, while normal calls append only bounded JSON tool results to turn history.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Current implementation limits verified from source and tests:

- Excludes subagent sessions (`header.origin === 'subagent'`) unconditionally and provides no full-text message search or event inspection arguments.
- Cold session `title` and `lastPromptAt` depend strictly on `sessionProjectionCache`; uncached cold sessions return `title: null` and fall back to `created_at` for `updated_at` rather than hydrating logs from persistence.
- Caps `limit` at `MAX_PAGE_LIMIT` (`100`) and collects all matching headers in memory before sorting and slicing `offset`/`limit`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
