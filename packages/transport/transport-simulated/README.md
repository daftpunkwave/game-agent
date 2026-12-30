---
description: "SimulatedGameTransport library providing an in-memory farm simulation behind TransportAdapter for deterministic tests and CLI demos."
kind: "package-library"
---

# @game-agent/transport-simulated

English | [中文](README.zh.md)

## Summary

`@game-agent/transport-simulated` implements `TransportAdapter` as a deterministic in-memory farm game driven by an injected `Clock`. Callers construct `SimulatedGameTransport` with agent IDs and an upgrade duration, run `gather`, `upgrade_farm`, and `say` actions, and call `advance()` after moving the clock to emit `farm.upgraded` settlement events. Snapshots intentionally expose both player-visible `city` fields and a hidden `intel` view so tests and demos can verify `VisibilityPolicy` cropping. It is built for testing and simulation, not modeling real games.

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

Instantiate `SimulatedGameTransport` with a `Clock` (such as `ManualClock` from `@game-agent/ports`) and pass it to `AgentRuntime` or gateway tests.

### When to choose it

Use this library for deterministic rule-layer simulation, visibility-policy tests, and CLI demos where time must advance under test control without external processes or network I/O. Production deployments targeting real games use `@game-agent/transport-mcp` or a custom `TransportAdapter` implementation instead.

### Entry point

Create `SimulatedGameTransport` with `SimulatedGameOptions`, read actions via `listActions()`, dispatch intents via `send()`, move the injected clock forward, and invoke `advance()` to release due `farm.upgraded` events; passing an unknown `agentId` to `snapshot()` or `send()` throws `Error`.

The catalog marks gathering and chat as immediate. A farm upgrade requires a visible `city.upgrading` value of `false` and reserves the farm upgrade group. The adapter supplies the configured duration and predicted level change. The game reports the actual result through `farm.upgraded`.

```ts
import { ManualClock } from '@game-agent/ports'
import { SimulatedGameTransport } from '@game-agent/transport-simulated'

const clock = new ManualClock(0)
const transport = new SimulatedGameTransport({
  clock,
  agents: ['farmer-1'],
  upgradeDurationMs: 5000,
})

await transport.connect()
const snap = await transport.snapshot('farmer-1')
```

See [`src/index.ts`](src/index.ts) for `SIMULATED_ACTIONS`, initial per-agent resources, and `inject(event)` testing hooks.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

`SimulatedGameTransport` maintains per-agent resource state, idempotency receipt caches, and pending upgrade timers purely in memory using the injected `Clock`.

### Design notes

- **Capabilities and actions**: Declares `{ honorsIdempotencyKey: true, deliversEvents: true, canPauseGameTime: true }` and exports `SIMULATED_ACTIONS` (`gather`, `upgrade_farm` with `consumesResources: true`, and `say`).
- **Idempotency and settlement**: `send()` caches receipts by `intent.idempotencyKey`; `gather` and `say` settle immediately (`completed`), while `upgrade_farm` deducts `50 * farmLevel` wood and returns `accepted` until `advance()` reaches `completeAt`.
- **Snapshot views and event injection**: `snapshot()` emits `city` (`food`, `wood`, `farmLevel`, `upgradeCost`, `upgrading`) alongside `intel` (`hiddenThreat`) to exercise visibility cropping, and `inject(event)` pushes scripted events such as player whispers directly to subscribers.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SimulatedGameTransport`, `SimulatedGameOptions`, and `SIMULATED_ACTIONS` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Transport Group Overview](../README.md) — compares shipped `TransportAdapter` implementations.
- [Transport Subsystem](../../../docs/subsystems/transport.md) — protocol conventions for `McpTransportAdapter` and `SimulatedGameTransport`.
- [`@game-agent/ports`](../../util/ports/README.md) — defines the `Clock` and `ManualClock` interfaces injected into simulations.
- [`@game-agent/gateway`](../../protocol/gateway/README.md) — enforces `VisibilityPolicy` cropping to strip the hidden `intel` view.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/gateway` and `@game-agent/decision`: `SimulatedGameTransport` emits the raw `city` and `intel` snapshot views, `SIMULATED_ACTIONS`, and `farm.upgraded` or injected events that `IngressGateway` filters before rules or models observe them.

#### KV Cache effect

None directly; visibility rules strip unwhitelisted views such as `intel` and coarsen values before any `DecisionEngine` prompt is built.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts):

- Implements only three fixed actions (`gather`, `upgrade_farm`, `say`) starting from fixed initial resources (`food: 50`, `wood: 60`, `farmLevel: 1`, `hiddenThreat: 7`); not intended to model real game mechanics.
- Scheduled `farm.upgraded` settlement events do not fire automatically on wall-clock timers; callers must invoke `advance()` explicitly after advancing the injected `Clock`.
- All agent state, idempotency receipts, and settled statuses live solely in memory and reset when the transport instance is recreated.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
