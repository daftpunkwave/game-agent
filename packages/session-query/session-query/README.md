---
description: "Abstract ctx.sessionQuery Service Definition with live-preferred reads, observation leases, lineage traces, and filter helpers."
kind: "package-reference"
---

# @game-agent/session-query

English | [中文](README.zh.md)

## Summary

`@game-agent/session-query` defines the `ctx.sessionQuery` (`SessionQueryEngine`) service contract for inspecting, tracing, filtering, and searching live and persisted sessions over a live-preferred corpus. Choose this package when consuming `ctx.sessionQuery` in controllers or tools, implementing a custom search provider, or reusing provider-independent semantic extraction (`extractSessionEventText`) and predicate helpers. Exact reads, replay validation, lineage/event tracing, and cached `SessionObservation` leases work identically across every provider, while `searchSessions` and `searchEvents` remain abstract for concrete backends.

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

Inject `sessionQuery` (`ctx.sessionQuery`) to read, observe, trace, or filter sessions without opening raw files directly, or subclass `SessionQueryEngine` when building a search backend.

### When to choose it

Consumers such as `@game-agent/api-session-controller` and `@game-agent/tool-session-list` inject `ctx.sessionQuery` rather than touching persistence directly so active in-memory sessions automatically take precedence over stored logs. Because `SessionQueryEngine` is abstract, deployments mount a concrete provider such as `@game-agent/session-query-sqlite` at runtime rather than mounting this package directly.

### Minimal configuration

Subclass `SessionQueryEngine` in a provider or declare it as a service dependency (`inject = ['sessionQuery']`); the base constructor accepts `Config` fields defined in [`src/config.ts`](src/config.ts):

```ts
import SessionQueryEngine from '@game-agent/session-query'

export const inject = ['sessionQuery']
```

Shared configuration fields validated in [`src/index.ts`](src/index.ts):

| Field | Type | Default | Constraints & Semantics |
|---|---|---|---|
| `readWindowMax` | `number` | `50` | Integer `>= 0`; maximum `before` or `after` neighboring events returned by `readEvent` |
| `persistedReadConcurrency` | `number` | `4` | Safe integer `>= 1`; max concurrent cold persistence reads in `readTitleSnapshots` |
| `preparedSessionCacheSize` | `number` | `5` | Safe integer `>= 1`; max unpinned cold `SessionObservation` restorations retained in LRU cache |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how `SessionQueryEngine` resolves the live-preferred corpus, caches cold observations, and computes lineage and surface traces; public contracts live in [Use this package](#use-this-package).

### Design concept

During `Service.init`, `SessionQueryEngine` registers `sessionListMetadataDefinition` (`key: 'sessionListMetadata'`, `stateVersion: 1`, `{ blank, lastPromptAt }`) on `ctx.sessionProjections`. `SessionCorpus` tracks optional `ctx.sessionPersistence` via `ctx.inject(['sessionPersistence'], ...)`, prefers live `ctx.sessions` entries, checks header compatibility (`assertSessionHeadersCompatible`), and balances cold logs in memory with `interruptedTurnClosers` (`readColdSessionLog`). `SessionObservationReader` builds disposable `SessionObservation` leases (`retain()`, `[Symbol.dispose]`), caching cold prepared sessions keyed by persistence identity and revision while pinning active leases (`refs > 0`) against LRU eviction. Pure helpers in `extraction.ts`, `documents.ts`, `filters.ts`, and `tracing.ts` handle semantic text extraction, surface classification (`current`, `shadowed`, `log-only`), regex-safe literal text filtering, ancestry/descendant graphs, and positional replacement chains, surfacing failures as closed `SessionQueryErrorCode` values on `SessionQueryError`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Abstract `SessionQueryEngine` service, `ctx.sessionQuery` augmentation, and package re-exports |
| [`src/config.ts`](src/config.ts) | `Config`, `SessionQueryErrorCode`, `SessionQueryError`, and default window/cache constants |
| [`src/types.ts`](src/types.ts) | Public record, filter, trace, observation, and paginated search interfaces (`./types` export) |
| [`src/corpus.ts`](src/corpus.ts) | `SessionCorpus` live-preferred listing, loading, and concurrent batch `projectMany` |
| [`src/observation.ts`](src/observation.ts) | `SessionObservationReader` with revision-keyed LRU cache and pinned observation leases |
| [`src/cold-read.ts`](src/cold-read.ts) | `readColdSessionLog` handle reader applying in-memory `interruptedTurnClosers` |
| [`src/list-metadata.ts`](src/list-metadata.ts) | `sessionListMetadataDefinition` projection (`blank`, `lastPromptAt`) |
| [`src/extraction.ts`](src/extraction.ts) | `extractSessionEventText` for first-party semantic event text |
| [`src/documents.ts`](src/documents.ts) | `buildSessionEventRecords` and `buildSessionEventSearchDocuments` surface folding |
| [`src/filters.ts`](src/filters.ts) | `filterSessionResults`, `filterSessionEventDocuments`, materializers, and `compileSessionTextFilter` |
| [`src/tracing.ts`](src/tracing.ts) | `eventRecords`, `currentSurfaceEvents`, `traceEvent`, and `traceSession` |
| [`src/sources.ts`](src/sources.ts) | `assertSessionHeadersCompatible` immutable header consistency guard |
| [`src/cursor.ts`](src/cursor.ts) | Branded opaque `SessionSearchCursor` helper |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [session-query/ package group](../README.md) — overview of the query contract, SQLite provider, and listing tools.
- [@game-agent/session-query-sqlite](../session-query-sqlite/README.md) — concrete FTS5 search implementation mounted as `ctx.sessionQuery`.
- [@game-agent/tool-session-list](../tool-session-list/README.md) — model tools reading `ctx.sessionQuery` metadata.
- [Session subsystem](../../../docs/subsystems/session.md) — session log format, projections, and persistence seams.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-query` defines the `ctx.sessionQuery` service contract, query helpers, and types without registering model tools, prompts, or conversation messages.

#### KV Cache effect

This package never injects tool definitions, system prompts, or messages into model requests, so it has no effect on KV Cache behavior.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Current implementation limits verified from source and tests:

- `SessionQueryEngine` is abstract and leaves `searchSessions` and `searchEvents` unimplemented, so deployments must mount a concrete backend such as `@game-agent/session-query-sqlite`.
- `extractSessionEventText` indexes only known first-party semantic fields (`user/message`, `assistant/message`, `tool/call`, `tool/result`, `todo/write`, `turn/end`) and excludes `reasoning` blocks, structural turn/step markers, and unknown merge-extended events or blocks.
- `SessionCorpus.load` inspects `persistence.list` before reading an unattached persisted log, and `listSessions`, `filterSessions`, and `traceSession` materialize all session records in memory without cursor pagination.
- `readEvent` caps raw neighboring events per side at `readWindowMax` (`50` by default), rejecting larger requests with `SESSION_QUERY_INVALID_WINDOW`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
