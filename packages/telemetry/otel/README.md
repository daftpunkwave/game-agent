---
description: "Kernel service providing independent OTLP HTTP exporters for ordinary analytics events and byte-bounded Session logs."
kind: "package-reference"
---

# @game-agent/otel

English | [中文](README.zh.md)

## Summary

`@game-agent/otel` registers the `ctx.otel` (`OTel`) kernel service to construct isolated OpenTelemetry OTLP HTTP log channels without creating ambient queues or collector connections at mount time. Consumers call `ctx.otel.createEventReporter` for count-batched product analytics with abort-cancellable HTTP delivery, or `ctx.otel.createSessionLogReporter` for serialized, byte-bounded session-log batches capped at `SESSION_LOG_MAX_REQUEST_BYTES` (`4_000_000` bytes). Each caller owns its reporter's redaction, queue bounds, and `shutdown` lifecycle.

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

Mount `@game-agent/otel` when a capability plugin (such as `@game-agent/session-telemetry-otel`) needs an explicit, isolated OTLP logs reporter managed through `ctx.otel`.

### When to choose it

Choose `@game-agent/otel` when separate telemetry streams must never share queues, headers, TLS agents, or OTLP endpoints. Avoid mounting or instantiating reporters in pure cognition packages or environments that lack collector endpoints; `@game-agent/trace` covers local in-process structured traces without network dependencies.

### Minimal configuration

Mount `@game-agent/otel` with zero plugin configuration in `game-agent.patch.yml` or via `ctx.plugin(...)`:

```yaml
- id: otel
  name: '@game-agent/otel'
```

`OTel` accepts no plugin-level `Config`; consumers supply transport and queue limits when calling `ctx.otel.createEventReporter(options)` or `ctx.otel.createSessionLogReporter(options)` as typed in [`src/index.ts`](src/index.ts).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the two independent OTLP channels enforce isolation, byte bounds, and cancellation; service usage is covered in [Use this package](#use-this-package).

### Design concept

Mounting `OTel` (`super(ctx, 'otel')`) registers only a stateless factory on `ctx.otel`. `EventLogReporter` uses OpenTelemetry's `BatchLogRecordProcessor` paired with `createEventLogExporter`, a `got`-backed OTLP JSON/gzip HTTP exporter that disables redirects (`followRedirect: false`), caps responses at 4 MiB, retries `429`/`502`/`503`/`504` up to 5 times (`backoffLimit: 5000`), destroys its HTTP(S) agent on shutdown, and aborts in-flight requests and retry waits when `shutdown(signal)` is cancelled. `SessionLogReporter` uses a custom `SessionLogProcessor` over `createLogExporter`: it measures each record's serialized JSON request once with `JsonLogsSerializer`, rejects single records larger than `maxRequestBytes` (1 to `4_000_000`), drains one request slot at a time within byte/batch limits (`maxQueueSize: 2048`, `maxExportBatchSize: 512`, `scheduledDelayMillis: 1000`, `exportTimeoutMillis: 30000` by default), emits watchdog warnings on `onFailure`, and supports `stopPending()` after outer shutdown deadlines. Neither channel supports `selfObsMeterProvider` or inherits ambient `OTEL_EXPORTER_OTLP_HEADERS`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `OTel` kernel `Service`, `ctx.otel` augmentation, and public type re-exports |
| [`src/event-log.ts`](src/event-log.ts) | `EventLogReporter`, `OTelEventRecord`, `EventLogOptions`, and abort-aware `shutdown(signal)` |
| [`src/event-transport.ts`](src/event-transport.ts) | Cancellable `got` OTLP HTTP exporter (`createEventLogExporter`) for ordinary events |
| [`src/session-log.ts`](src/session-log.ts) | `SessionLogReporter`, `SESSION_LOG_MAX_REQUEST_BYTES`, `resolveSessionLogLimits`, and byte-bounded `SessionLogProcessor` |
| [`src/transport.ts`](src/transport.ts) | Shared `LogExporterOptions`, `createLogExporter`, and explicit header/agent resolution (`logTransportOptions`) |
| [`locale/en.json`](locale/en.json) | English plugin metadata title (`otel`) |
| [`locale/zh.json`](locale/zh.json) | Chinese plugin metadata title |
| [`tests/event-log.spec.ts`](tests/event-log.spec.ts) | Event channel tests covering cancellation, redirects, agent cleanup, and response caps |
| [`tests/session-log.spec.ts`](tests/session-log.spec.ts) | Session channel tests covering byte limits, serialization containment, watchdog timeouts, and isolation |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [telemetry/ package group](../README.md) — overview of trace and OpenTelemetry packages.
- [Telemetry subsystem](../../../docs/subsystems/telemetry.md) — integration with session telemetry capture and redaction.
- [@game-agent/session-telemetry-otel](../../session/session-telemetry-otel/README.md) — consumer mounting `SessionLogReporter` for feedback-authorized session logs.
- [@game-agent/trace](../trace/README.md) — in-process structured trace sinks with no network dependency.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/otel` provides outbound OTLP log export factories on `ctx.otel` and never registers model tools, prompts, or conversation messages.

#### KV Cache effect

This package never touches model requests, tool definitions, or conversation state, so it has no effect on KV Cache behavior.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Current implementation limits verified from source and tests:

- `SessionLogProcessor` enforces `SESSION_LOG_MAX_REQUEST_BYTES` (`4_000_000` uncompressed UTF-8 bytes) and rejects any single serialized record exceeding `maxRequestBytes` without truncating or splitting payloads.
- `SessionLogReporter.shutdown()` takes no `AbortSignal` to cancel an unsettled active HTTP request; callers must pair `stopPending()` with an outer deadline so queued records are dropped while an in-flight socket finishes settling.
- Self-observability metering (`selfObsMeterProvider`) is excluded from `LogExporterOptions` and `SessionLogProcessorOptions`, leaving exporter internal metrics inactive.
- `OTel` validates no collector endpoint or resource attributes when mounted; configuration errors surface only when a consumer invokes `createEventReporter` or `createSessionLogReporter`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
