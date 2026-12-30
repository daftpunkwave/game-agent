---
description: Application host service and single-flight agent scheduler with fault backoff for game-agent runtimes.
kind: package-reference
---

# @game-agent/app

English | [中文](README.zh.md)

## Summary

Use `GameAgentHost` (`ctx.gameAgents`) to run multiple NPCs in one Node.js process. The host shares a `ProposalHost` across NPCs and gives each its own `Agent`, `Session`, and `AgentScheduler`. Each scheduler steps its `AgentRuntime` on demand, at the next tree deadline, or on a heartbeat, and backs off after errors.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>

## Use this package

### Install and mount

Because `GameAgentHostConfig` requires a live `Clock` instance (and optionally a `TimerPort`), mount `GameAgentHost` programmatically alongside `createAppContext()` rather than passing scalar YAML options:

```ts
import { createAppContext, GameAgentHost } from '@game-agent/app'

const ctx = createAppContext()
ctx.plugin(GameAgentHost, {
  clock: { now: () => Date.now() },
})
```

### Configuration

`GameAgentHostConfig` configures the host clock, timer backend, heartbeat interval, and fault-backoff envelope:

| Option | Type | Default | Purpose |
|---|---|---|---|
| `clock` | `Clock` | required | Monotonic or wall clock passed into `AgentScheduler` to compute `wakeAt` deltas |
| `timers` | `TimerPort` | Node `setTimeout` / `clearTimeout` | Timer implementation for scheduling deferred ticks and backoff delays |
| `heartbeatMs` | `number` | `60000` | Maximum delay between scheduled ticks when an agent sets no earlier `wakeAt` |
| `initialBackoffMs` | `number` | `1000` | Initial retry delay after `step()` rejects |
| `maxBackoffMs` | `number` | `300000` | Exponential backoff cap across consecutive step failures |
| `processGeneration` | `MonotonicGenerationSource` | process-local source | Generation source used for owner-fenced resource acquisition when a stable `ownerId` is reused |

### Public API

`ctx.gameAgents` exposes `GameAgentHost` (`Service` key `'gameAgents'`) and standalone scheduler primitives:

| Symbol | Role | Source |
|---|---|---|
| `createAppContext()` | Instantiates a fresh kernel `Context` initialized for app hosting | [index.ts](src/index.ts) |
| `GameAgentHost` | Manages game runtimes by ID (`spawn`, `applyFleet`, `takeover`, `wake`, `get`, `list`, `stop`, `stopAll`) | [host.ts](src/host.ts) |
| `AgentScheduler` | Single-flight execution loop coordinating `wake()`, heartbeat timers, `wakeAt` deadlines, and exponential fault backoff | [scheduler.ts](src/scheduler.ts) |
| `TimerPort`, `SchedulableAgent`, `SchedulerOptions`, `GameAgentHostConfig` | Structural contracts for clocks, timers, and schedulable agent instances | [scheduler.ts](src/scheduler.ts) |

For a managed account, call `await ctx.gameAgents.applyFleet(fleet.control(agentId), options)` at startup and after each relevant change. Supply the authenticated transport, matching `agentId` and `account` reference, and ordinary runtime options except the tree and profile. The [fleet](../../fleet/fleet/README.md) supplies the scheduled tree, persona, and spending limits. A deployment ceiling must use the same currency. The lower daily and total limits apply.

Wait for the returned `FleetAcknowledgement` before handing the account to a person. It identifies the account, revision, target status, tree version, takeover lease, and actual connection state. A pause, takeover, or release revokes permission, drains the scheduler and outstanding sends, and disconnects. `takeover(agentId)` exposes a current fenced lease only while the external operator token and fleet revision remain valid. A return to active control opens a fresh connection and observes the game again. A superseded transition rejects. Only `applyFleet` can restart a managed ID.

Each host startup grants permission to one runtime instance. Calling `stop`, `stopAll`, or replacing an instance revokes its permission immediately. Retained references cannot reconnect or dispatch, even when the host reuses the same fleet grant. Obtain the replacement through `get` after startup completes.

External takeover uses a separate `FleetRuntimeOptions.takeoverTransport`, so operator commands do not share the NPC runtime connection. After `applyFleet` acknowledges `takeover`, call `listTakeoverActions` and `sendTakeover` with the returned `ExternalTakeoverLease`. `takeoverStore` persists pending, accepted, and uncertain command records. Recovery retries only an idempotent pending command with the same lease, queries accepted commands when the transport supports status queries, and renews owner and reservation leases while a channel is idle. A recovered reservation is transferred to the current owner before settlement when the coordinator supports transfer. Handback remains blocked while a command or resource reservation is uncertain, and a non-stale owner-release failure is retained for a later lifecycle retry.

-----

<a id="understand-the-implementation"></a>

## Understand the implementation

<details>
<summary>Architecture and source map</summary>

### Design concept

`AgentScheduler` isolates re-entrancy so multiple `wake()` calls arriving while `step()` is awaiting I/O collapse into a single `rerun` flag instead of overlapping ticks. When `step()` throws, the scheduler records a `category: 'fault', name: 'step.failed'` trace on `ctx` if available, doubles the backoff up to `maxBackoffMs`, and clears queued reruns during backoff so failing loops cannot busy-spin. On plugin `dispose`, `GameAgentHost` fires `stopAll()` to tear down every registered scheduler.

### Source map

| File | Responsibility |
|---|---|
| [index.ts](src/index.ts) | Defines `createAppContext()` and re-exports host and scheduler symbols |
| [host.ts](src/host.ts) | Implements `GameAgentHost` (`ctx.gameAgents`) managing live agent entries and disposal cleanup |
| [scheduler.ts](src/scheduler.ts) | Implements `AgentScheduler` single-flight stepping, `wakeAt` scheduling, and exponential backoff |

</details>

-----

<a id="further-exploration"></a>

## Further exploration

- [`@game-agent/app-boot`](../app-boot/README.md): Process bootstrap and profile composition driving application startup.
- [`@game-agent/agent-runtime`](../../core/agent-runtime/README.md) — game lifecycle and behavior tree driven by each scheduler.
- [Core Subsystem](../../../docs/subsystems/core.md): Runtime lifecycle and behavior-tree stepping model.

-----

<a id="model-experience"></a>

## Model Experience

None, as `@game-agent/app` manages process-level agent hosting and scheduling ticks without adding system prompt sections, tools, or turn context.

#### KV Cache effect

This package introduces no prompt text or model schema entries, so it has no effect on KV cache reuse.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

`GameAgentHost` focuses on single-process agent lifecycle coordination and leaves cluster-wide sharding or persistence to outer orchestrators.

- The host coordinates one process. Managed runtimes share an in-memory checkpoint store by default. Supply a durable `checkpoint` for process restarts. The default `processGeneration` is monotonic within one process. Deployments that need a durable cross-host generation should inject a source backed by their coordination service. The deployment must coordinate account ownership across hosts and propagate new file revisions to each owner. The takeover transport and command store must be independently reachable by the operator path.
- A dispatch fence is carried to the game transport, while the game service must enforce the owner epoch and fencing token with its own compare-and-set state.
- During fault backoff after a failed `step()`, pending `rerun` wake signals do not immediately trigger another step until the active backoff timer fires and succeeds.
- The application owns the Agent registry. After a spawn, `ctx.gameAgents.get(id)?.agent` and `ctx.agents.get(id)` return the same object. Plugin disposal awaits `stopAll()`.

<a id="dev-note"></a>

### Dev Note

<details>
<summary>Developer notes</summary>

None.

</details>
