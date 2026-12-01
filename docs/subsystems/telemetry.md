# Telemetry Subsystem

English | [中文](telemetry.zh.md)

Telemetry in **game-agent** splits cleanly between structured runtime event traces (`packages/telemetry/`) and kernel/session OpenTelemetry export (`packages/session/session-telemetry*`).

## Runtime trace (`@game-agent/trace`)

[`@game-agent/trace`](../../packages/telemetry/trace/README.md) records every gateway stage, tree tick, decision, settlement, operator action, and fault as a `TraceRecord` (`{ at, agentId, category, name, tags, detail }`) across seven categories (`tick`, `intent`, `settlement`, `ingress`, `decision`, `operator`, `fault`):

| Component | Behavior |
|---|---|
| `MemoryTraceSink` | Bounded ring-like in-memory buffer retaining the latest records |
| `JsonlTraceSink` | Append-only JSON Lines file writer with explicit `flush()` and error containment |
| `FanOutTraceSink` / `nullTraceSink` | Broadcasts records to multiple sinks or discards them cleanly |
| `filterTrace` | Pure selection filter by `agentId`, `categories`, `tags`, `since`, and `until` |

None of the trace sinks throw into the agent's hot path.

## Kernel OpenTelemetry channels

| Package | Service | Responsibility |
|---|---|---|
| [`@game-agent/otel`](../../packages/telemetry/otel/README.md) | `ctx.otel` (`OTel`) | Factory for isolated `EventLogReporter` (count-batched ordinary events) and byte-bounded `SessionLogReporter` channels; each consumer drains and disposes its own reporter |
| [`@game-agent/session-telemetry`](../../packages/session/session-telemetry/README.md) | `ctx.sessionTelemetry` | Captures, projects, and redacts session events at the reporting seam before backend handoff |
| [`@game-agent/session-telemetry-otel`](../../packages/session/session-telemetry-otel/README.md) | `OpenTelemetrySessionBackend` | Ships feedback-authorized, byte-bounded session log batches over OpenTelemetry HTTP |
