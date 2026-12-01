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

Import `@game-agent/trace` wherever a runtime, gateway, or test harness emits or filters structured agent execution events.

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
