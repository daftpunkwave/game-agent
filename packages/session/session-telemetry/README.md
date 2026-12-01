---
description: "SessionTelemetryBackend capture seam (ctx.sessionTelemetry) projecting, filtering, and redacting session logs before backend export."
kind: "package-library"
---

# @game-agent/session-telemetry

English | [中文](README.zh.md)

## Summary

`@game-agent/session-telemetry` owns the capture side of session-event reporting (`ctx.sessionTelemetry`, `SessionTelemetryBackend`). Its `SessionTelemetryCoordinator` subscribes to canonical session firehose events and `agent/error` notifications, builds one deep-copied `SessionTelemetryRecord` per logical event, dispatches the synchronous fail-closed `session-telemetry/record` redaction waterfall, and forwards redacted records cleanly to backends such as [`@game-agent/session-telemetry-otel`](../session-telemetry-otel/README.md).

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

Use `@game-agent/session-telemetry` when writing telemetry capture/redaction plugins (`session-telemetry/record` waterfall listeners) or implementing reporting backends such as `@game-agent/session-telemetry-otel`. Although classified as `package-library` in the repository document standard (exporting types, coordinator, and `Context` augmentation cleanly), backends compose it as a kernel `Service` implementation.

### Entry point

Instantiate `SessionTelemetryCoordinator` or subscribe to `session-telemetry/record` from [`src/index.ts`](src/index.ts):

```ts
import { SessionTelemetryCoordinator, type SessionTelemetryRecord } from '@game-agent/session-telemetry'

ctx.on('session-telemetry/record', (record, next) => next())
```

Redaction listeners return a (possibly transformed) `SessionTelemetryRecord` synchronously; throwing inside any listener fails closed by withholding that single record from export without disturbing the agent loop or rewriting canonical session logs.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Separating capture/redaction (`session-telemetry`) from transport (`session-telemetry-otel` + `@game-agent/otel`) guarantees canonical stored logs remain untouched while deployments compose additive redaction listeners on `session-telemetry/record`. If no redaction rule mounts, exported records match captured deep copies unchanged; if a listener throws, containment drops only the affected export record.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SessionTelemetryBackend` (`ctx.sessionTelemetry`), severity/status types, and `session-telemetry/record` waterfall |
| [`src/coordinator.ts`](src/coordinator.ts) | `SessionTelemetryCoordinator` driving live firehose and on-demand session log capture |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of persistence, projections, and telemetry.
- [`@game-agent/session-telemetry-otel`](../session-telemetry-otel/README.md) — OTLP HTTP backend consuming captured session logs.
- [Telemetry Subsystem](../../../docs/subsystems/telemetry.md) — trace and OTLP reporting architecture.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-telemetry` captures, redacts, and exports session logs out-of-band without modifying prompts or tools.

#### KV Cache effect

Purely copies and redacts events off the canonical session stream, leaving model KV Cache prefixes completely untouched.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Telemetry redaction and export enforce fail-closed capture semantics:

- Ships zero built-in redaction rules on `session-telemetry/record`; without mounted deployment rules, deep-copied records reach the backend unredacted.
- Listener exceptions inside `session-telemetry/record` fail closed by suppressing that record rather than retrying or exposing raw content.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
