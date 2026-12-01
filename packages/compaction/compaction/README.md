---
description: "Abstract compaction service seam (ctx.compaction), log-only compaction/* session events, checkpoint message source helpers, and surface tool-pairing cut checks."
kind: "package-reference"
---

# @game-agent/compaction

English | [中文](README.zh.md)

## Summary

`@game-agent/compaction` defines the backend-independent compaction service seam (`ctx.compaction` via abstract `CompactionEngine`), durable `compaction/*` session events, `ManualCompactionError`, `compactCheckpointSource`, and positional tool-pairing balance checks. Concrete backends implement automatic pressure or overflow reduction (`compactIfNeeded`), idle manual compaction (`compactNow`), and bounded span compaction (`compactRegion`). This package ships no concrete provider or configuration schema, so mounting it without a backend supplies no compaction runtime.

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

Use `@game-agent/compaction` when implementing a custom `CompactionEngine` backend, calling `ctx.compaction` from a driver or command, or recognizing persisted compaction checkpoints via `@game-agent/compaction/checkpoint`.

<a id="when-to-choose-it"></a>
### When to choose it

Choose `@game-agent/compaction` when authoring a custom compaction provider or building a client/consumer that must stay independent of `@game-agent/compaction-basic`. For standard LLM-based summarization and token-meter triggers, mount `@game-agent/compaction-basic` directly instead of subclassing here. Client and wire bundles that must inspect `compact-checkpoint` messages without pulling `@game-agent/kernel` should import `@game-agent/compaction/checkpoint` or `@game-agent/compaction/types`.

<a id="minimal-configuration"></a>
### Minimal configuration

Mount a concrete provider such as `@game-agent/compaction-basic`, or subclass `CompactionEngine` and mount your class on the kernel context; the abstract service declares no plugin `Config` schema in [`src/index.ts`](src/index.ts):

```ts
import { CompactionEngine } from '@game-agent/compaction'
import type { Context } from '@game-agent/kernel'

export default class CustomCompactionEngine extends CompactionEngine {
  constructor(ctx: Context) {
    super(ctx)
  }
  // Implement compactIfNeeded, compactNow, and compactRegion
}
```

Key exported contracts:

- `CompactionEngine` (`ctx.compaction`) — abstract `Service` declaring `compactIfNeeded(agent, trigger, signal)`, `compactNow(agent, signal, sourceCommandId?)`, and `compactRegion(start, end, agent, signal?)`.
- `'compaction/summary-error'` — kernel `waterfall` event allowing listeners (such as `@game-agent/compaction-image-offload`) to record a durable surface repair before retrying a failed summary request.
- `toolPairingBalancedBefore(session, seq)` / `toolPairingBalancedAfter(session, seq)` — cached surface-order checks preventing cuts across unanswered `tool-call` / `tool/result` pairs.
- `compactCheckpointSource(compactionId, sourceCommandId?)` / `isCompactCheckpointSource(source)` — constructor and type guard for replacement `user/message` events (`kind: 'compact-checkpoint'`).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

<a id="design-concept"></a>
### Design concept

`CompactionEngine` isolates trigger policy, summarization strategy, and token measurement from callers such as `@game-agent/command-compact` and `@game-agent/agent-loop`. In `src/types.ts`, the seam merges four log-only events (`compaction/start`, `compaction/summary`, `compaction/end`, `compaction/prune`) into `SessionEventMap` without `surfaceOp`, so locking, inputs, and shadow prices are recorded durably while replacement messages enter `session.surface` through explicit `replace` operations. Because compaction rewrites surface positions and makes visible `seq` numbers non-monotonic, `src/tool-pairing.ts` caches per-`replaceGeneration` balance states in a `WeakMap<Session, BalanceCache>` derived strictly from current surface order.

<a id="source-map"></a>
### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `CompactionEngine` service (`ctx.compaction`), `ManualCompactionError`, and `compaction/summary-error` event |
| [`src/types.ts`](src/types.ts) | `CompactionResult` and `SessionEventMap` merges for `compaction/start`, `summary`, `end`, and `prune` |
| [`src/checkpoint.ts`](src/checkpoint.ts) | Kernel-free `./checkpoint` subpath exporting `compactCheckpointSource` and `isCompactCheckpointSource` |
| [`src/tool-pairing.ts`](src/tool-pairing.ts) | Incremental per-surface `toolPairingBalancedBefore` and `toolPairingBalancedAfter` checks |
| [`src/brand.ts`](src/brand.ts) | Branded `CompactionId` type and constructor |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/compaction-basic`](../compaction-basic/README.md) — default `CompactionEngine` implementation driven by `ctx.tokenMeter` and LLM summarization.
- [`@game-agent/command-compact`](../command-compact/README.md) — human `/compact` command built on `ctx.compaction.compactNow`.
- [`@game-agent/compaction-image-offload`](../compaction-image-offload/README.md) — listener recovering `IMAGE_OFFLOAD_REQUIRED` errors via `compaction/summary-error`.
- [`@game-agent/session`](../../core/session/README.md) — underlying `Session`, `SessionSurface`, and `replace` semantics.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through concrete `CompactionEngine` providers and replacement `user/message` nodes tagged with `compactCheckpointSource`; the abstract seam adds no prompt text, tools, or `SessionSurface` nodes by itself, and its `compaction/*` session events remain log-only.

#### KV Cache effect

This package builds no model requests directly; any KV Cache invalidation or prefix reuse depends on how a concrete `CompactionEngine` backend formats summarization calls and replacement `user/message` boundaries.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries of the compaction seam verified in [`src/`](src/index.ts):

- `CompactionEngine` is an abstract `Service` base class; loading `@game-agent/compaction` without a concrete provider registers no working implementation on `ctx.compaction`.
- `toolPairingBalancedBefore` and `toolPairingBalancedAfter` validate surface order incrementally and throw if a `tool/result` appears without a preceding open `tool-call` or if a surface seq is missing from the log.
- Because `compaction/summary` and `compaction/prune` carry no `surfaceOp`, pure surface-token consumers depend on providers appending the synchronous `replace` event immediately after the metering event.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
