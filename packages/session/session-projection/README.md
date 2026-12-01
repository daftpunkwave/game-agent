---
description: "Extensible session-projection registry (ctx.sessionProjections) serving whole current values of log-derived state."
kind: "package-reference"
---

# @game-agent/session-projection

English | [中文](README.zh.md)

## Summary

`@game-agent/session-projection` provides `SessionProjectionRegistry` (`ctx.sessionProjections`), enabling independent plugins to fold durable `SessionEvent` logs into typed per-session projections (`ProjectionDefinition`). It exposes a merge-extensible `SessionProjectionMap` type table via `./types`, serves live snapshots (`snapshot`, `stateOf`, `onChanged`, `onEventChanged`), caches cold summaries (`summaryKeys`, `cachedSnapshot`), and restores checkpoints cleanly across reloads (`restore`, `hydrate`).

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

Depend on `@game-agent/session-projection` whenever plugins fold durable session logs into incremental derived state (for example `sessionStats`, `sessionTitle`, `turnOutline`, `tokenMeter`, `workingDirectory`, or `actionCards`). Client bundles import only the pure type table through `./types`.

### Minimal configuration

`@game-agent/session-projection` exports `SessionProjectionRegistry` as default (`ctx.sessionProjections`) without taking plugin `Config` fields (`config: {}`):

```ts
import SessionProjectionRegistry from '@game-agent/session-projection'

ctx.plugin(SessionProjectionRegistry)
```

See [`src/index.ts`](src/index.ts) for `register`, `snapshot`, `stateOf`, `onChanged`, and checkpoint restoration methods, and [`src/types.ts`](src/types.ts) for `SessionProjectionMap` (`./types`).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

By hosting one shared incremental fold registry (`ctx.sessionProjections`), `@game-agent/session-projection` eliminates duplicate whole-log scans across UI panels, title generators, compaction triggers, and search controllers. Each `ProjectionDefinition` supplies a versioned schema and pure `init` / `apply` reducers keyed into `SessionProjectionMap`, while checkpoint/floor helpers (`restoreFloor`, `hydrate`) integrate directly with `@game-agent/session-projection-cache`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SessionProjectionRegistry` (`ctx.sessionProjections`), registration, live snapshots, and checkpoint coordination |
| [`src/types.ts`](src/types.ts) | Merge-extensible `SessionProjectionMap`, `SessionProjectionViewValues`, and summary exclusions (`./types`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of persistence and projections.
- [`@game-agent/session-projection-cache`](../session-projection-cache/README.md) — durable checkpoint cache persisted on `storageDomain`.
- [`@game-agent/session`](../../core/session/README.md) — append-only `SessionEvent` source feeding every projection.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, when downstream context plugins (`@game-agent/time-context`, `@game-agent/compaction-basic`, `@game-agent/working-directory`) read projection state to inform prompt assembly; `ctx.sessionProjections` itself never injects prompt text or tools.

#### KV Cache effect

This service folds session events in memory and introduces no prompt or tool mutations affecting KV Cache prefixes directly.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Projection state accuracy relies on pure reducers and checkpoint backing:

- Projections must be pure deterministic folds over `SessionEvent` sequences; side effects inside `apply` break cold replay parity.
- In-memory projection registry resets across restarts unless paired with `@game-agent/session-projection-cache` or re-folded from persisted logs.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
