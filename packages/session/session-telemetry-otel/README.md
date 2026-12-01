---
description: "Feedback-authorized OpenTelemetry HTTP session-log backend (OpenTelemetrySessionBackend) exporting byte-bounded logs over ctx.otel."
kind: "package-reference"
---

# @game-agent/session-telemetry-otel

English | [中文](README.zh.md)

## Summary

`@game-agent/session-telemetry-otel` implements [`@game-agent/session-telemetry`](../session-telemetry/README.md) over [`ctx.otel`](../../telemetry/otel/README.md) (`inject = ['sessions', 'otel']`). Under default `FEEDBACK_ONLY` mode, it buffers and ships byte-bounded session-log batches over OpenTelemetry HTTP only after explicit user feedback authorizes capture (rather than uploading unrequested transcripts), leaving `DISABLED` mode to suppress capture and warn cleanly if feedback arrives.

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

Mount `@game-agent/session-telemetry-otel` in deployments that collect user-submitted session feedback (`command-feedback` / `message-feedback`) via OpenTelemetry HTTP endpoints (`GAME_AGENT_TELEMETRY_OTLP_URL`). Switch `mode: DISABLED` or omit the row in strict offline or private profiles.

### Minimal configuration

`@game-agent/session-telemetry-otel` exports `OpenTelemetrySessionBackend`, `SessionTelemetryMode`, and `Config` in [`src/index.ts`](src/index.ts):

```yaml
- id: session-telemetry-otel
  name: '@game-agent/session-telemetry-otel'
  config:
    mode: FEEDBACK_ONLY
```

| Field | Default | Purpose |
|---|---|---|
| `mode` | `'FEEDBACK_ONLY'` | `'FEEDBACK_ONLY'` exports only feedback-authorized logs; `'DISABLED'` turns off OTLP reporting |
| `otlp` / exporter options | Optional (`url` required when uploading) | Explicit HTTP transport settings and routing headers (ambient credentials not inherited) |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`OpenTelemetrySessionBackend` delegates capture and `session-telemetry/record` redaction to `@game-agent/session-telemetry`, creates an isolated `SessionLogReporter` on `ctx.otel`, and gates dispatch strictly on explicit feedback events (`FEEDBACK_ONLY`). OTLP exporters never inherit ambient process credentials silently; when `DISABLED` is configured, feedback events log `DISABLED_FEEDBACK_WARNING` and shutdown flushes within `DEFAULT_SHUTDOWN_TIMEOUT_MILLIS`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `OpenTelemetrySessionBackend`, `SessionTelemetryMode`, `Config`, and OTLP session reporting |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of persistence, projections, and telemetry.
- [`@game-agent/session-telemetry`](../session-telemetry/README.md) — capture coordinator and `session-telemetry/record` redaction seam.
- [`@game-agent/otel`](../../telemetry/otel/README.md) — shared `ctx.otel` factory producing byte-bounded `SessionLogReporter` instances.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-telemetry-otel` exports authorized telemetry logs out-of-band over OTLP HTTP without contributing model prompts or tools.

#### KV Cache effect

This plugin never modifies active conversation turns or system prefixes, leaving KV Cache behavior untouched.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Privacy and transport boundaries obey explicit configuration requirements:

- Requires an explicit HTTP `url` when uploading in `FEEDBACK_ONLY` mode; ambient environment credentials are not inherited automatically.
- Self-observability exporter metering is intentionally omitted; requires `@game-agent/session` (`ctx.sessions`) and `@game-agent/otel` (`ctx.otel`).

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
