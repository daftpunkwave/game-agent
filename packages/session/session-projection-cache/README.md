---
description: "Durable per-session projection checkpoint cache (ctx.sessionProjectionCache) with throttled write-behind on storageDomain."
kind: "package-reference"
---

# @game-agent/session-projection-cache

English | [中文](README.zh.md)

## Summary

`@game-agent/session-projection-cache` implements `SessionProjectionCache` (`ctx.sessionProjectionCache`), persisting per-session projection checkpoints (`session_projcache` domain, `per-record` layout) via `ctx.storageDomain` (`inject = ['storageDomain', 'sessionProjections', 'sessions']`). It writes checkpoints at mandatory points (session creation, `turn/end`, disposal) plus configurable throttling (`writeEveryEvents`, `writeIntervalMs`), heals transparently from write errors, and speeds up cold session list reads (`cachedSnapshot`).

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

### When to choose it

Mount `@game-agent/session-projection-cache` (enabled in `@game-agent/base`) whenever hosts list many historical sessions or need instant startup snapshots (`sessionStats`, `sessionTitle`, `turnOutline`) without re-scanning every JSONL/SQLite log on cold reads.

### Minimal configuration

`@game-agent/session-projection-cache` requires positive `writeEveryEvents` and `writeIntervalMs` thresholds in [`src/index.ts`](src/index.ts):

```yaml
- id: session-projection-cache
  name: '@game-agent/session-projection-cache'
  config:
    writeEveryEvents: 50
    writeIntervalMs: 5000
```

| Field | Default | Purpose |
|---|---|---|
| `writeEveryEvents` | (required) | Maximum committed events per session forcing a durable checkpoint between mandatory points |
| `writeIntervalMs` | (required) | Maximum milliseconds a dirty checkpoint waits before throttled write-behind |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`projectionCacheDomainSpec` (`spec.ts`) defines one `sessions` table keyed by `SessionId` holding `{ ver, seq, val }` projection rows plus lineage identity (`checkpointIdentity`). `SessionProjectionCache` subscribes to `sessionProjections` / `sessions`, flushes asynchronously at mandatory lifecycle boundaries (`turn/end`, session creation/disposal), and treats cache writes as fail-soft—logging warnings on I/O failures and self-healing on the next checkpoint.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SessionProjectionCache` (`ctx.sessionProjectionCache`), `Config`, write-behind scheduler, cold hydration |
| [`src/spec.ts`](src/spec.ts) | `projectionCacheDomainSpec`, `CheckpointRecord`, and `checkpointIdentity` schema helpers |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of persistence and projections.
- [`@game-agent/session-projection`](../session-projection/README.md) — `ctx.sessionProjections` registry cached by this plugin.
- [`@game-agent/storage-domain`](../../storage/storage-domain/README.md) — domain-partitioned storage seam backing `session_projcache`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-projection-cache` caches host projection checkpoints onto local domain storage without entering model prompts or tools.

#### KV Cache effect

Purely optimizes host projection reads on cold starts and has zero impact on LLM KV Cache reuse.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Checkpointing trades strict per-event durability for throttled write-behind throughput:

- Both `writeEveryEvents` and `writeIntervalMs` must be provided explicitly as positive integers in `Config`.
- Requires `storageDomain`, `sessionProjections`, and `sessions`; failed checkpoint writes log warnings rather than aborting turns and self-heal on later checkpoints or log re-folds.
- If a newer checkpoint cut supersedes an older write while its durability flush is pending, the older write is discarded instead of overwriting the newer row.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
