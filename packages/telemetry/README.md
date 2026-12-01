---
description: "The telemetry package group: structured agent trace records/sinks and OpenTelemetry OTLP export channels."
kind: "package-group"
---

# telemetry/ — Trace Records & OpenTelemetry Channels

English | [中文](README.zh.md)

## Summary

The `telemetry/` package group divides **game-agent** observability into two standalone surfaces: deterministic in-process trace recording and OpenTelemetry OTLP HTTP log export. `@game-agent/trace` defines `TraceRecord` shapes, pure filters, and non-throwing memory or JSON Lines sinks consumed by gateways, behavior trees, and tests. `@game-agent/otel` provides a kernel service (`ctx.otel`) creating isolated ordinary-event and byte-bounded session-log OTLP channels without sharing queues or collector identities.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

`packages/telemetry/` separates local runtime trace sinks from kernel-mounted OpenTelemetry transport factories:

| Package | Kind | Role |
|---|---|---|
| [`otel/`](otel/README.md) | `package-reference` | Kernel service (`ctx.otel`) creating isolated ordinary-event (`EventLogReporter`) and byte-bounded session-log (`SessionLogReporter`) OTLP HTTP exporters |
| [`trace/`](trace/README.md) | `package-library` | `TraceRecord`, `TraceCategory`, `filterTrace`, and non-throwing `MemoryTraceSink`, `JsonlTraceSink`, `FanOutTraceSink`, and `nullTraceSink` |

<a id="related-documentation"></a>
## Related documentation

- [Telemetry subsystem](../../docs/subsystems/telemetry.md) — cross-package telemetry architecture connecting `telemetry/` with session reporting backends.
- [Architecture](../../docs/architecture.md#10-observability) — how runtime gateways, tree ticks, and faults emit `TraceRecord` events.
- [@game-agent/session-telemetry](../../packages/session/session-telemetry/README.md) — session-level capture and redaction seam mounted over `ctx.otel`.

<a id="dev-note"></a>
## Dev Note

None.
