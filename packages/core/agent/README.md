---
description: "Live Agent registry plugin (@game-agent/agent): defines the Agent interface, factory delegation, AsyncLocalStorage initiator scope, turn-boundary projection, and agent/* lifecycle events."
kind: "package-reference"
---

# @game-agent/agent

English | [中文](README.zh.md)

## Summary

`@game-agent/agent` provides `ctx.agents` (`AgentRegistry`), the abstract registry, factory delegation hub, and event vocabulary for live Agents in the modular kernel loop. It separates the public `Agent` contract (inbox `steer`/`followup`/`inject`, `cancel`, `whenIdle`, `model`, `runInInitiator`) from the concrete driver (`@game-agent/agent-loop`). Choose this package as the shared dependency for plugins that inspect, message, or react to agents (`agent/created`, `agent/pre-step`, `agent/turn-end`, `agent/model-changed`, `agent/disposed`). Only one `AgentFactory` may be registered at a time, and `create()`/`resume()` fail until a driver provides it.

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

Mount `@game-agent/agent` once per deployment alongside `@game-agent/session-projection` and a concrete driver such as `@game-agent/agent-loop` so `ctx.agents` is populated.

### When to choose it

Choose `@game-agent/agent` whenever a capability plugin, command, or tool needs to look up live agents (`ctx.agents.get(id)`), subscribe to scoped `agent/*` events, create/resume handles (`ctx.agents.create()` / `ctx.agents.resume()`), or inspect `currentInitiator()` without depending on `@game-agent/agent-loop`.

### Minimal configuration

Mount `@game-agent/agent` in Kernel YAML (it defines no `Config` fields):

```yaml
- id: agent
  name: '@game-agent/agent'
```

See [`src/index.ts`](src/index.ts) and [`src/runtime-types.ts`](src/runtime-types.ts) for `AgentRegistry`, `Agent`, `AgentFactory`, and all `agent/*` event contracts.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how factory delegation, initiator tracking, projections, and archive admission work; usage is covered in [Use this package](#use-this-package).

### Design concept

`AgentRegistry` (`inject = ['sessionProjections']`) holds live `Agent` instances keyed by `SessionId`, registers `turnBoundaryProjectionDefinition` and `modelSelectionProjectionDefinition` on `ctx.sessionProjections`, and installs `installTurnArchiveAdmission()` for workspace archive safety. Concrete drivers call `setFactory()` to supply `create` and `resume`, while `register()` / `enter()` / `announce()` enforce rollback if synchronous creation listeners throw. An `AsyncLocalStorage<Agent>` tracks `currentInitiator()` across async execution (`requireInitiator()`), and `agentEvents` / `assembleContextFor` bind `@game-agent/scope` carriers so agent-scoped listeners only observe their target agent's lifecycle and prompt assemblies. `foldConsumedWork()` derives whether an aborted or empty turn consumed actual model/tool work.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `AgentRegistry` (`ctx.agents`), `AgentFactory`, `AgentHandle`, and initiator tracking |
| [`src/runtime-types.ts`](src/runtime-types.ts) | `AgentOptions`, `PreStepDecision`, `RequestErrorAction`, `Inbox`, and `agent/*` events |
| [`src/types.ts`](src/types.ts) | Type-only `Agent`, `InboxTarget`, `InboxState`, `TurnBoundaryProjection`, and `ModelSelection` |
| [`src/dispatch.ts`](src/dispatch.ts) | `agentCarrier`, `agentEvents`, `emitAgentEvent()`, and `assembleContextFor()` |
| [`src/model-selection.ts`](src/model-selection.ts) | `AgentModel`, `modelSelectionProjectionDefinition`, and `installModelSelection()` |
| [`src/projection.ts`](src/projection.ts) | `turnBoundaryProjectionDefinition` folding open turn/step state |
| [`src/consumed-work.ts`](src/consumed-work.ts) | `ConsumedWork` and `foldConsumedWork()` accounting for interrupted turns |
| [`src/archive-admission.ts`](src/archive-admission.ts) | `installTurnArchiveAdmission()` blocking archive during open turns |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/core/`](../README.md) — group overview of runtime and loop packages.
- [`@game-agent/agent-loop`](../agent-loop/README.md) — concrete `AgentFactory` and `ReactLoopAgent` implementation.
- [`@game-agent/session`](../session/README.md) — underlying event-sourced session store backing every `Agent`.
- [`@game-agent/scope`](../scope/README.md) — scope keys and carriers used by `agentEvents` and `assembleContextFor`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/agent-loop` and `@game-agent/system-prompt`: `@game-agent/agent` owns no LLM adapter or prompt sections directly, instead providing `assembleContextFor()` to route prompt assembly through an agent's session and scope, plus `agent/model-selection` projection state and `agent/pre-step` interception hooks.

#### KV Cache effect

None directly; `agent/model-changed` notifications and `assembleContextFor()` allow downstream plugins to observe model switches or adjust assembly without mutating the base `AgentRegistry`.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the single-factory delegation and initiator-scope model:

- **Requires an external `AgentFactory`**: `ctx.agents.create()` and `ctx.agents.resume()` fail unless a concrete driver such as `@game-agent/agent-loop` has registered a factory via `setFactory()`.
- **One factory per registry**: `AgentRegistry` allows at most one active `AgentFactory` at a time and resets when its owning context disposes.
- **Listeners must not await `agent.whenIdle()` inside synchronous `agent/created`**: Creation holds queued inputs until `agent/created` listeners finish, so awaiting `whenIdle()` inside a creation listener would deadlock.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
