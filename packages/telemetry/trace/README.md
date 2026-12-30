---
description: "Structured TraceRecord types, non-throwing memory and JSONL sinks, and pure trace filters for runtime observability."
kind: "package-library"
---

# @game-agent/trace

English | [中文](README.zh.md)

## Summary

`@game-agent/trace` provides structured `TraceRecord` events, pure filtering, and non-throwing sinks for monitoring, debugging, and replaying headless game clients. Gateways, behavior trees, and host runtimes call `TraceSink.write` with records classified into seven `TraceCategory` values (`tick`, `intent`, `settlement`, `ingress`, `decision`, `operator`, `fault`) without risking exceptions on hot paths. Use `MemoryTraceSink` for bounded in-memory retention, `JsonlTraceSink` for serialized append-only files, `FanOutTraceSink` to compose sinks, or `nullTraceSink` to discard output.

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

Import `@game-agent/trace` wherever a runtime, gateway, or test rig emits or filters structured agent execution events.

### When to use it

Protocol gateways (`@game-agent/gateway`), `@game-agent/agent-runtime`, `@game-agent/app`, and simulation tests use `@game-agent/trace` to capture deterministic execution timelines without coupling to network exporters. Choose this library for local structured tracing; choose `@game-agent/otel` when shipping remote OpenTelemetry logs.

### Entry point

Construct a sink, emit `TraceRecord` values, and filter retained records as exported in [`src/index.ts`](src/index.ts):

```ts
import { MemoryTraceSink, filterTrace, type TraceRecord } from '@game-agent/trace'

const sink = new MemoryTraceSink(100)
const record: TraceRecord = {
  at: 1000,
  agentId: 'agent-1',
  category: 'tick',
  name: 'tree.tick',
  tags: ['farm'],
  detail: { status: 'running' },
}
sink.write(record)
const matches = filterTrace(sink.records(), { categories: ['tick'], tags: ['farm'] })
```

`TraceSink.write` never throws into callers; `JsonlTraceSink` tracks failed disk writes on `sink.failures` and resolves `flush()` once queued appends finish or fail.

### Replay and evaluate one agent

`replayTrace` orders records by timestamp and preserves input order for ties. `firstTraceDifference` returns the first difference in timestamps or retained fields, or `undefined` when they match. Both functions read traces without issuing game commands.

```ts
import { evaluateTrace, firstTraceDifference, replayTrace } from '@game-agent/trace'

const timeline = replayTrace(records, 'agent-1')
const report = evaluateTrace(records, 'agent-1')
const difference = firstTraceDifference(expectedRecords, records, 'agent-1')
```

Replay retains recognized lifecycle names, identifiers and measurements. The projection drops player text, model rationales, arguments and diagnostics. Raw sinks still write the records they receive. Keep free text out of identifiers and remove sensitive fields at the source.

Pass the original records to `evaluateTrace` in writer order. A late settlement can carry a game timestamp earlier than the local receipt. The evaluation follows the order in which the runtime observed transitions, even when the displayed timeline sorts them differently. For older logs without `runtime.started` markers, analyze each run separately to avoid matching reused tick IDs.

| Metric | Interpretation |
|---|---|
| `decisions` | Limited requests count separately. Latency includes sample count, mean and maximum. Usage sums reported token counts only. A measurement without samples is `null`. |
| `preemptions` | Measure suspension to a higher-priority sibling starting or resuming in the same `tickId`. A runtime restart clears unmatched suspensions. Ambiguous matches and backward clock readings count as `unmatched`. |
| `actions` | Join receipts, settlements and queries by `intentId`. An accepted command that becomes `in-doubt` contributes to `accepted` and `inDoubt`, leaving `pending`. A later confirmed result replaces uncertainty. Conflicting outcomes count separately. |
| `goals` | Pair by `goalId` and optional `actorRef`. Count intermediate `goal.progress` transitions as `progress`. A `goal.uncertain` moves the goal from `open` to `uncertain` until further progress or a final result. Fulfillment divides completions by paired completions plus failures. An empty denominator returns `null`. |
| `resources` | Sum declared catalog costs once per dispatched intent, including rejected and uncertain sends. Confirm actual spending with the game. Undeclared costs count toward `missingCosts`. |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section describes sink retention, serialized JSONL writes, and filter semantics; public API usage is covered in [Use this package](#use-this-package).

### Design concept

`MemoryTraceSink` appends records to a bounded array and shifts out the oldest entry whenever length exceeds `capacity`, returning a shallow copy from `records()`. `JsonlTraceSink` serializes writes through an internal promise chain (`pending`), recursively creating parent directories with `mkdir(..., { recursive: true })` and appending `${JSON.stringify(record)}\n`; rejected file operations increment `failureCount` instead of rejecting `flush()`. `FanOutTraceSink` forwards each record sequentially across an array of sinks, while `nullTraceSink` drops every record cleanly. `filterTrace` evaluates `agentId`, `categories`, `tags` (matches when at least one tag overlaps), `since` (`at >= since`), and `until` (`at <= until`) without mutating input records.

### Source map

| File | Role |
|---|---|
| [`src/replay.ts`](src/replay.ts) | Single-agent timelines and first-difference checks |
| [`src/evaluation.ts`](src/evaluation.ts) | Decision, task, goal, command and declared cost metrics |
| [`src/index.ts`](src/index.ts) | `TraceRecord`, `TraceCategory`, `TraceSink` implementations, and `filterTrace` |
| [`tests/trace.test.ts`](tests/trace.test.ts) | Unit tests covering multi-criteria `filterTrace` and bounded `MemoryTraceSink` eviction |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [telemetry/ package group](../README.md) — overview of trace and OpenTelemetry packages.
- [Telemetry subsystem](../../../docs/subsystems/telemetry.md) — how trace records fit alongside OpenTelemetry export.
- [@game-agent/contracts](../../protocol/contracts/README.md) — `JsonObject` contract used by `TraceRecord.detail`.
- [@game-agent/otel](../otel/README.md) — kernel OTLP HTTP exporter service for remote analytics and session logs.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/trace` records structured observability events and sinks strictly outside model context, prompts, and tool schemas.

#### KV Cache effect

This library never constructs or alters model inputs or tool definitions, so it has no effect on KV Cache behavior.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Current implementation limits verified from source and tests:

- `MemoryTraceSink` evicts oldest records via `Array.prototype.shift()`, assuming small-to-medium capacities rather than O(1) ring-buffer indexing at high throughput.
- `JsonlTraceSink` counts write errors via `failures` without emitting error callbacks, rotating files, or capping file size on disk.
- Provides no built-in streaming reader or parser for reloading `.jsonl` trace files back into `TraceRecord[]`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
