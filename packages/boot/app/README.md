---
description: Application host service and single-flight agent scheduler with fault backoff for game-agent runtimes.
kind: package-reference
---

# @game-agent/app

English | [中文](README.zh.md)

## Summary

`@game-agent/app` provides `createAppContext()`, `AgentScheduler`, and `GameAgentHost` (`ctx.gameAgents`) to host running agents in a Node.js process. Each hosted agent gets a dedicated single-flight scheduler that wakes immediately on demand, aligns periodic ticks to `heartbeatMs` or the agent's `wakeAt`, backs off exponentially on uncaught step errors, and stops cleanly when the plugin unloads.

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

### Public API

`ctx.gameAgents` exposes `GameAgentHost` (`Service` key `'gameAgents'`) and standalone scheduler primitives:

| Symbol | Role | Source |
|---|---|---|
| `createAppContext()` | Instantiates a fresh Cordis `Context` initialized for app hosting | [index.ts](src/index.ts) |
| `GameAgentHost` | Host service tracking spawned agents by ID (`spawn`, `get`, `list`, `wake`, `stop`, `stopAll`, `wakeAll`) | [host.ts](src/host.ts) |
| `AgentScheduler` | Single-flight execution loop coordinating `wake()`, heartbeat timers, `wakeAt` deadlines, and exponential fault backoff | [scheduler.ts](src/scheduler.ts) |
| `TimerPort`, `SchedulableAgent`, `SchedulerOptions`, `GameAgentHostConfig` | Structural contracts for clocks, timers, and schedulable agent instances | [scheduler.ts](src/scheduler.ts) |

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
- [`@game-agent/agent`](../../core/agent/README.md): Core agent loop and runtime contracts stepped by schedulers.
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

- Manages a purely in-memory process-local agent table; `spawn()` rejects duplicate `agentId` entries in the same host and provides no cross-process coordination or restart recovery.
- During fault backoff after a failed `step()`, pending `rerun` wake signals do not immediately trigger another step until the active backoff timer fires and succeeds.
- Plugin disposal invokes `void this.stopAll()`, firing agent stops without awaiting slow asynchronous teardown handlers from the caller context.

<a id="dev-note"></a>

### Dev Note

<details>
<summary>Developer notes</summary>

None.

</details>
