---
description: "Opt-in durable wall-clock and elapsed-time request context plugin gated by refreshIntervalMs and browser time zones."
kind: "package-reference"
---

# @game-agent/time-context

English | [中文](README.zh.md)

## Summary

`@game-agent/time-context` injects durable, source-attributed wall-clock and elapsed-time messages (`'time-context'`) before eligible model requests. By combining session projections (`lastMessageTime`, `lastInjectionTime`, `browserTimeZones`), configurable `refreshIntervalMs` throttling (default 10 minutes), and UTC-safe formatting via `@game-agent/util-time`, it gives models temporal grounding without spoiling KV Cache prefixes between steps.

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

Enable `@game-agent/time-context` when agents run long-lived sessions or schedule-aware tasks where telling the model current date/time and elapsed gaps helps planning without breaking prefix caching on rapid consecutive tool calls.

### Minimal configuration

`@game-agent/time-context` (`inject = ['agents', 'sessionProjections']`) accepts optional formatting and throttling settings in [`src/index.ts`](src/index.ts):

```yaml
- id: time-context
  name: '@game-agent/time-context'
  config:
    timeZone: UTC
    refreshIntervalMs: 600000
```

| Field | Default | Purpose |
|---|---|---|
| `timeZone` | Process local zone | Fallback display time zone when the open turn has no unique browser time zone |
| `refreshIntervalMs` | `600000` (10 min) | Minimum elapsed milliseconds between durable injections (`0` injects every eligible step) |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Using a registered session projection (`timeContextStateSchema`), the plugin tracks timestamps of model-visible events and previous `'time-context'` messages across reloads. On pre-step checks, if `refreshIntervalMs` has elapsed or time-zone metadata changed cleanly at a turn boundary (`deriveBrowserTimeZoneContext`), it emits a durable user message carrying localized wall clock (`timestamp.ts`) and compact elapsed duration (`formatDuration`), keeping consecutive rapid tool steps untouched.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin `apply` (`name = 'time-context'`), `Config`, projection state schema, duration formatting |
| [`src/request-zone.ts`](src/request-zone.ts) | Browser time-zone derivation and rendering (`deriveBrowserTimeZoneContext`, `renderBrowserTimeZoneContext`) |
| [`src/timestamp.ts`](src/timestamp.ts) | Locale-stable wall-clock timestamp formatter (`createTimestampFormatter`, `formatTimestamp`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`context/`](../README.md) — group overview of dynamic model context plugins.
- [`@game-agent/agent`](../../core/agent/README.md) — pre-step processing hook that invokes context injectors.
- [`@game-agent/util-time`](../../util/time/README.md) — duration decomposition and time-zone helpers.

-----

<a id="model-experience"></a>
## Model Experience

### Pre-step durable time message (`time-context`)

#### What the model sees

On eligible steps (when `refreshIntervalMs` elapses or turn time zone initializes), the model receives a short durable user-role message stating the current formatted wall clock, active time zone, and elapsed duration since the last message.

#### Token effect

Adds roughly one short line (~15-30 tokens) at most once per `refreshIntervalMs` (default 10 minutes), rather than on every tool step.

#### KV Cache effect

Because the timestamp is persisted append-only inside message history rather than interpolated into the system prompt, rapid consecutive steps inside the interval hit the KV Cache cleanly.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Time injection relies on local or reported clocks and projection state:

- If a host clock steps backward between turns, `formatDuration` clamps elapsed spans cleanly to `0s`.
- Requires both `ctx.agents` and `ctx.sessionProjections`; non-session runtimes (`@game-agent/agent-runtime`) inject time separately via `Clock`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
