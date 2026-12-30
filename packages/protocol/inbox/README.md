---
description: "Bounded, cursor-addressed AgentEvent inbox with sliding-window eventId deduplication and overflow accounting."
kind: "package-library"
---

# @game-agent/inbox

English | [中文](README.zh.md)

## Summary

`@game-agent/inbox` stores processed `AgentEvent` records for a single agent behind a monotonic cursor so behavior trees and decision runtimes can resume cleanly without reprocessing duplicates. `IngressGateway` appends events via `EventInbox.append`, while consumers query `readAfter(cursor, limit)` and free buffer slots with `acknowledge(cursor)`. Memory stays strictly bounded by `capacity` and `dedupeWindow`, dropping the oldest entry on overflow and incrementing `dropped`. Callers can save a JSON checkpoint to resume after a restart.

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

### When to use it

Use `@game-agent/inbox` when buffering inbound `AgentEvent` items between `IngressGateway` and an agent runtime or `TreeHost` wait node (`countEventsAfter`). It is a pure in-memory library with no kernel plugin interface.

### Entry point

Construct `new EventInbox({ capacity, dedupeWindow })`, append `AgentEvent` values from `IngressGateway`, read newer entries from a saved cursor, and acknowledge processed cursors. See [`src/index.ts`](src/index.ts) for all exported members.

```ts
import { EventInbox } from '@game-agent/inbox'

const inbox = new EventInbox({ capacity: 256, dedupeWindow: 1024 })
const stored = inbox.append(agentEvent) // InboxEntry | undefined (when duplicate)
const batch = inbox.readAfter(0, 50)
if (batch.length > 0) inbox.acknowledge(batch.at(-1)!.cursor)
```

`append` returns `undefined` without advancing `lastCursor` if `event.eventId` is within the `dedupeWindow`; when `size` exceeds `capacity`, the oldest retained entry is shifted out and `dropped` increments by `1`.

Save `inbox.checkpoint()` as JSON. Use `inbox.restore(checkpoint, agentId)` on a new inbox to recover the cursor, unacknowledged entries, drop count and recent IDs, including IDs of acknowledged events. Reducing `capacity` on restore discards older entries and increments `dropped`. The current `dedupeWindow` limits the restored ID history.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`EventInbox` assigns strictly increasing integer cursors starting at `1` (`lastCursor` returns `0` before the first append). Stored entries live in ascending cursor order inside an array, while recent `eventId` values are tracked in parallel by a `@game-agent/deque` `Deque<string>` and a `Set<string>` so `remember()` evicts the oldest ID in `O(1)` amortized time once `dedupeWindow` is exceeded. `readAfter(cursor, limit)` scans entries with `entry.cursor > cursor` up to `limit`, and `acknowledge(cursor)` removes contiguous acknowledged entries from the head of the array without rolling back `nextCursor` or `recentIdSet`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `EventInbox`, `InboxEntry`, and `InboxOptions` (`capacity`, `dedupeWindow`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/protocol/`](../README.md) — group overview of the protocol boundary.
- [Protocol Subsystem](../../../docs/subsystems/protocol.md) — how `EventInbox` fits at the end of the ingress pipeline.
- [`@game-agent/gateway`](../gateway/README.md) — `IngressGateway.accept` appends deduplicated events here.
- [`@game-agent/contracts`](../contracts/README.md) — defines the `AgentEvent` shape stored in each `InboxEntry`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/gateway` and downstream agent runtimes that read recent `EventInbox` entries into `DecisionEngine` context or behavior-tree `wait-event` nodes; this package performs no prompt construction itself.

#### KV Cache effect

This package has no direct KV Cache impact; acknowledging processed entries and capping `readAfter(..., limit)` keeps the event window passed to downstream decisions bounded.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the intentionally small in-memory ring-buffer design.

- **Local continuity**. A checkpoint preserves the local event window. The host must handle any gaps in the upstream event stream.
- **Bounded deduplication window**: Once more than `dedupeWindow` unique events arrive, the oldest `eventId` values are evicted from `recentIdSet`, so a very late duplicate can be accepted again.
- **Head-drop on capacity overflow**: When unacknowledged entries exceed `capacity`, `append` drops the oldest entry (`entries.shift()`) silently aside from incrementing `inbox.dropped`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
