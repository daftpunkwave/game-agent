---
description: "Headless single-agent game runtime library (@game-agent/agent-runtime): wires TransportAdapter, gateways, EventInbox, IntentLedger, TreeRunner, and DecisionEngine."
kind: "package-library"
---

# @game-agent/agent-runtime

English | [中文](README.zh.md)

## Summary

`@game-agent/agent-runtime` implements `AgentRuntime`, the pure cognition-layer headless game client runtime for **game-agent**. It connects an injected `TransportAdapter` through `IngressGateway` and `EgressGateway`, mirrors cropped observations onto the `TreeRunner` blackboard, reconciles overdue or `in-doubt` intents in `IntentLedger`, ticks behavior trees, and dispatches bounded `DecisionEngine` proposals. Choose this library when assembling simulations or live game agents without coupling cognition to Node I/O. It exposes no kernel plugin surface; host composition supplies all ports (`Clock`, `Rng`, `IdSource`, `TransportAdapter`, `DecisionEngine`, `TraceSink`).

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

### When to use it

Use `@game-agent/agent-runtime` from booters (`@game-agent/app-boot`), simulation runners, or test harnesses whenever running one `TreeDefinition` against a `TransportAdapter` under deterministic visibility and quota policies. Because it is a cognition package with no Node I/O and no plugin registration, callers construct and drive `AgentRuntime` directly.

### Entry point

Construct `AgentRuntime` with `AgentRuntimeOptions`, call `start()`, and advance via `step()` and `settle()`. See [`src/index.ts`](src/index.ts) and [`src/runtime.ts`](src/runtime.ts) for exact contracts.

```ts
import { AgentRuntime } from '@game-agent/agent-runtime'

const runtime = new AgentRuntime(options)
await runtime.start()
const step = await runtime.step()
await runtime.settle()
await runtime.stop()
```

`step()` returns `{ status: 'success' | 'failure' | 'running', wakeAt? }`, while `status()` returns an `AgentStatus` snapshot covering connection state, open intents, inbox counters, decision count, and accumulated token usage.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how `AgentRuntime` orchestrates gateways, trees, and decisions; usage is covered in [Use this package](#use-this-package).

### Design concept

`AgentRuntime` owns an `IntentLedger` (defaulting `graceMs` to `30_000`, `graceRatio` to `0.2`, `defaultSettleMs` to `600_000`), an `EventInbox` (default `capacity: 1_000`, `dedupeWindow: 5_000`), an `IngressGateway`, an `EgressGateway`, and a `TreeRunner`. On `start()`, it connects the transport, loads the action catalog into `EgressGateway`, subscribes to raw events (waking listeners on stored inbox entries), and refreshes the first cropped `Observation`. Each `step()` polls the transport if `transport.poll` is defined, reconciles overdue intents via `transport.queryCommand`, optionally refreshes `Observation` and mirrors `<view>.<field>` onto `runner.blackboard`, and ticks the tree. Action and decision handles execute asynchronously in `inflight` while `TreeRunner` polls `handleStatus()`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel re-exporting `AgentRuntime`, `AgentRuntimeOptions`, `StepResult`, and `AgentStatus` |
| [`src/runtime.ts`](src/runtime.ts) | `AgentRuntime` lifecycle (`start`, `step`, `settle`, `stop`, `replaceTree`, `status`) and `TreeHost` bridge |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/core/`](../README.md) — group overview of runtime and loop packages.
- [Core Subsystem](../../../docs/subsystems/core.md) — architecture of `AgentRuntime.step` and cooperating packages.
- [`@game-agent/decision`](../decision/README.md) — bounded AI decision engine called by `decision` tree leaves.
- [`@game-agent/gateway`](../../protocol/gateway/README.md) — single ingress/egress gateways enforcing visibility and quotas.
- [`@game-agent/behavior-tree`](../../behavior/behavior-tree/README.md) — `TreeRunner` and `TreeHost` contracts driven by `AgentRuntime`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/decision` and `@game-agent/gateway`: `AgentRuntime` never formats raw prompts itself, instead feeding cropped `Observation` snapshots, recent `EventInbox` events (up to `recentEventLimit`), and `EgressGateway.actions()` catalogs into `DecisionEngine.decide()`.

#### KV Cache effect

None directly; `AgentRuntime` delegates prompt assembly and tool ordering to `DecisionEngine` and `EgressGateway`, keeping its own blackboard and handle state outside model context.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints enforce cognition isolation and fail-closed command safety:

- **No direct Node I/O**: `pnpm check:boundaries` forbids filesystem, network, or subprocess imports inside `@game-agent/agent-runtime`; all I/O enters through injected ports.
- **No automatic retries on `in-doubt` intents**: Commands whose `transport.send` throws mark their tree handle `failed` and remain open in `IntentLedger` until reconciled.
- **Decision leaves require an injected `DecisionEngine`**: If `options.decision` is omitted, any `decision` behavior-tree leaf fails immediately.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
