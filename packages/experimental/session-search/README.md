---
description: "Opt-in profile layer that gives the agent five tools to search and read earlier sessions in the same workspace, backed by an isolated in-memory SQLite index opened at the first search."
kind: "package-bundle"
---

# @game-agent/experimental-session-search

English | [中文](README.zh.md)

## Summary

`@game-agent/experimental-session-search` is a profile layer that lets the agent search and read earlier sessions from the current workspace, for example to answer how an earlier problem was fixed. Its patch inserts an isolated group holding an in-memory `@game-agent/session-query-sqlite` index, opened at the first search, and `@game-agent/tool-session-query`, which adds five session-history tools. The group keeps its own `ctx.sessionQuery`, so the profile's provider outside the group is unchanged. GUI lists hide the bundle until a profile enables it.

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

### Using this bundle in a profile

List `"@game-agent/experimental-session-search"` after `"@game-agent/base"` in `gameAgent.profile.bundles` of a profile under `$GAME_AGENT_HOME/profiles/<name>`, then boot it with `pnpm game-agent --profile <name>`. The inserted rows inject `sessions`, `sessionProjections`, `tools`, `systemPrompt`, and `agents` from the enclosing tree, all of which `@game-agent/base` mounts.

```json
{
  "name": "game-agent-profile-session-search",
  "private": true,
  "dependencies": {},
  "gameAgent": {
    "profile": {
      "bundles": ["@game-agent/base", "@game-agent/experimental-session-search"]
    }
  }
}
```

[`package.json`](package.json) sets `gameAgent.bundle.listedByDefault` to `false`, so GUI lists do not show the bundle before a profile enables or installs it.

### What you get

[`game-agent.patch.yml`](game-agent.patch.yml) inserts one group:

| Rows | Role | Details |
|---|---|---|
| `optional-session-search` (`kernel:group`) | Isolation | `isolate: { sessionQuery: true }` gives the group's rows their own `ctx.sessionQuery` scope |
| `optional-session-query-sqlite` | Full-text index | `@game-agent/session-query-sqlite` with `path: ':memory:'` and `openAt: first-search`; SQLite opens at the first search and the index lasts only as long as the process |
| `optional-tool-session-query` | Model tools | `@game-agent/tool-session-query` with its default config (`maxSearchResults: 100`, `searchTimeoutMs: 30000`); registers five tools and one system-prompt section |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

The package has no plugin of its own. [`src/index.ts`](src/index.ts) is an empty module entry; the bundle is the patch. The patch inserts one `kernel:group` row whose `config` lists the two child rows. Because the group isolates `sessionQuery`, the child `@game-agent/session-query-sqlite` provides `ctx.sessionQuery` only inside the group, and `@game-agent/tool-session-query` resolves that provider; outside the group, `ctx.sessionQuery` still resolves to the profile's own provider, such as the `openAt: never` mount in `@game-agent/base`. Other injected services resolve from the enclosing tree.

Because the index path is `:memory:`, each process starts with an empty index. At each search the provider reconciles live sessions from `ctx.sessions` and, when `ctx.sessionPersistence` is mounted, persisted sessions, then queries its SQLite FTS5 tables.

### Source map

| File | Role |
|---|---|
| [`game-agent.patch.yml`](game-agent.patch.yml) | The isolated group and its two rows |
| [`package.json`](package.json) | Declares `gameAgent.bundle` with `patch` and `listedByDefault: false`, and depends on both row packages |
| [`src/index.ts`](src/index.ts) | Empty module entry |
| [`locale/en.json`](locale/en.json) and seven translations | Bundle display title and description; detailed usage stays in this README |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/experimental/`](../README.md) — group overview of experimental packages.
- [`@game-agent/tool-session-query`](../tool-session-query/README.md) — the five tools, their arguments, and workspace authorization.
- [`packages/session-query/`](../../session-query/README.md) — the `ctx.sessionQuery` seam these rows provide and consume.
- [`@game-agent/session-query-sqlite`](../../session-query/session-query-sqlite/README.md) — index configuration, reconciliation, and FTS5 ranking.
- [`@game-agent/kernel-group`](../../kernel/group/README.md) — group rows and isolation.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through the `@game-agent/tool-session-query` row, which owns the tool schemas and result formats.

#### What the model sees

A system-prompt section named `tool:session-query` tells the model to use `session_search` for prior sessions or `session_event_search` within one session, and to follow a useful hit with the trace and read tools. The five tools are:

| Tool | What it does |
|---|---|
| `session_search` | Literal full-text search over other sessions in the caller's workspace, returning the strongest matching event per session; filters cover session ids, creation time, parents, availability, and event metadata |
| `session_event_search` | Literal full-text search inside one authorized session; in the current session it excludes the step making the call |
| `session_trace` | The ancestor and descendant lineage around one session, limited to the caller's workspace |
| `session_event_trace` | Direct replacements of one event and its relationships to cited source events |
| `session_event_read` | One full event, with optional summaries of neighboring raw events |

#### Token effect

Five tool schemas and one short prompt section in every request while mounted. A search result lists at most 100 hits, each with a snippet of at most 240 code points; a read result carries one full event.

#### KV Cache effect

The schemas and prompt section are fixed while the bundle is mounted, so they stay in the stable request prefix; adding or removing the bundle changes the tool list and the cached prefix.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints follow from the inserted rows and their configuration.

- **In-memory index**: nothing persists across processes; the first search in each process opens SQLite and builds the index.
- **Workspace scope**: `session_search` returns only sessions whose working directory equals the caller's, never the caller's own session; a session with no workspace cannot search or read other sessions.
- **Built-in SQLite required**: the index uses `node:sqlite` with FTS5; if it fails to open, search calls fail with `SESSION_QUERY_INDEX_FAILED`.
- **Result cap**: one search returns at most 100 hits (`maxSearchResults`), and the result says when the cap is reached.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
