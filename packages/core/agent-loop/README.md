---
description: "Concrete React-loop agent driver and factory plugin (@game-agent/agent-loop): drives turns, model calls, tool batches, inbox persistence, and ordered teardown."
kind: "package-reference"
---

# @game-agent/agent-loop

English | [中文](README.zh.md)

## Summary

`@game-agent/agent-loop` provides `ctx.agentLoop` (`AgentLoop`), the concrete `AgentFactory` and `ReactLoopAgent` driver for `@game-agent/agent`. It coordinates scoped session creation/resumption (`@game-agent/session`, optional `@game-agent/session-persistence`), request reconstruction from the session surface (`@game-agent/llm`), system prompt admission (`@game-agent/system-prompt`), tool batch execution (`@game-agent/tools`), durable agent inbox projections, and retry/interception hooks (`agent/pre-step`, `agent/request`, `agent/request-error`). Choose this package as the default loop plugin in any Kernel-composed agent deployment.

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

Mount `@game-agent/agent-loop` alongside `agents`, `sessions`, `llm`, `tools`, `systemPrompt`, and `sessionProjections` to register the active `AgentFactory` and optionally start declarative `agents`.

### When to choose it

Choose `@game-agent/agent-loop` for every Kernel-based conversational or tool-using agent runtime. For deterministic behavior-tree game clients without Kernel plugin composition, use [`@game-agent/agent-runtime`](../agent-runtime/README.md) instead.

### Minimal configuration

Mount `@game-agent/agent-loop` in Kernel YAML with optional `maxParallelToolCalls` and declarative `agents`:

```yaml
- id: agent-loop
  name: '@game-agent/agent-loop'
  config:
    maxParallelToolCalls: 10
    agents: []
```

| Field | Type | Default | Description |
|---|---|---|---|
| `maxParallelToolCalls` | `Volatile<number>` | `10` | Maximum concurrent concurrency-safe tool calls per step (`1` forces serial execution) |
| `agents` | `Array` | `[]` | Declarative agent entries (`id`, optional `sessionId` or `resumeSessionId`, `provider`, `model`, `reasoningEffort`, `maxTokens`, `cwd`) |

See [`src/index.ts`](src/index.ts) for `AgentLoop`, `Config`, `CONFIGURED_AGENT_IDENTITIES_KEY`, and `'agent-loop/config-start-failed'`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how `AgentLoop` manages lifecycles, request reconstruction, and inbox durability; configuration is covered in [Use this package](#use-this-package).

### Design concept

`AgentLoop` implements `AgentFactory`, registers `inboxProjectionDefinition` (`inbox` durable projection), applies optional launcher-owned `configuredAgentIdentities` over declarative entries, and tracks all live agents and startup jobs in `FactoryOwnership` for deterministic teardown. Each `ReactLoopAgent` mints a `@game-agent/scope` child context, runs `agent/pre-step` interception over claimed `ReactLoopInbox` entries, commits `systemUpdates` via `@game-agent/system-prompt`, records `request/header` snapshots, derives chat history directly from `session.surface`, streams `AssistantStreamAttempt` chunks from `ctx.llm`, dispatches tool calls via `ctx.tools.execute()`, repairs interrupted turns with `interruptedTurnClosers()`, and flushes persistence on step and turn boundaries.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `AgentLoop` (`ctx.agentLoop`), `Config`, `FactoryOwnership`, and startup/teardown lifecycle |
| [`src/agent.ts`](src/agent.ts) | `ReactLoopAgent` step/turn loop, request reconstruction, retry/error hooks, and tool loop |
| [`src/inbox.ts`](src/inbox.ts) | `ReactLoopInbox` and `inboxProjectionDefinition` durable inbox projection |
| [`src/assistant-stream.ts`](src/assistant-stream.ts) | `AssistantStreamAttempt` process-local framing and durable stream accumulation |
| [`src/runtime-context.ts`](src/runtime-context.ts) | `RuntimeContextProjection` admitting dynamic context snapshots |
| [`src/constants.ts`](src/constants.ts) | `DEFAULT_MAX_PARALLEL_TOOL_CALLS` (`10`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/core/`](../README.md) — group overview of runtime and loop packages.
- [`@game-agent/agent`](../agent/README.md) — `ctx.agents` registry and `agent/*` event contracts implemented by `AgentLoop`.
- [`@game-agent/session`](../session/README.md) — append-only log and `SessionSurface` from which requests are reconstructed.
- [`@game-agent/system-prompt`](../system-prompt/README.md) — assembles system sections, dynamic context snapshots, and tool definitions per step.
- [`@game-agent/tools`](../tools/README.md) — executes tool batches under `maxParallelToolCalls`.

-----

<a id="model-experience"></a>
## Model Experience

### `ReactLoopAgent` request reconstruction

#### What the model sees

On every step, `ReactLoopAgent` reconstructs the full `LlmCallConfig` and message transcript from `session.surface` (system sections, dynamic runtime-context snapshots, user/steer/followup/inject inputs, assistant tool calls, and tool results) and streams assistant responses and tool calls through `ctx.llm`.

#### Token effect

Prompt size grows across turns with session messages, runtime-context snapshot refreshes, and tool outputs until compaction or pruning plugins rewrite the `SessionSurface`.

#### KV Cache effect

Preserving canonical `request/header` state, stable `systemPrompt` prefixes, and append-only `session.surface` turns maximizes provider prefix KV Cache reuse across steps within a turn and across consecutive turns.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the concrete loop and configuration contracts:

- **Mutually exclusive `sessionId` and `resumeSessionId` per agent entry**: `validateConfiguredAgents` rejects any declarative agent row that defines both `sessionId` and `resumeSessionId`, or duplicates an exact session identity across entries.
- **No model inference without `ctx.llm` and `ctx.tools`**: `AgentLoop` declares `static inject = ['agents', 'sessions', 'llm', 'tools', 'systemPrompt', 'sessionProjections']` and cannot activate without all six services.
- **Durable persistence requires `@game-agent/session-persistence`**: Without an optional `sessionPersistence` service, `AgentLoop` still runs in-memory sessions, but `resume()` and persisted `resumeSessionId` entries fail to load prior history.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
