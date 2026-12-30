# Core Subsystem

English | [中文](core.zh.md)

`packages/core/` uses one `AgentLoop` for conversational agents and game NPCs. [`@game-agent/agent-runtime`](../../packages/core/agent-runtime/README.md) binds each NPC's `Agent` and `Session` to a game connection and behavior tree. [`@game-agent/decision`](../../packages/core/decision/README.md) prepares each model request and validates the proposed actions.

## Packages

| Package | Service / Entry | Responsibility |
|---|---|---|
| [`@game-agent/agent-runtime`](../../packages/core/agent-runtime/README.md) | `AgentRuntime` | Single-agent game runtime wiring `TransportAdapter`, `IngressGateway`, `EgressGateway`, `EventInbox`, `IntentLedger`, `TreeRunner`, and `DecisionEngine` (forbidden from direct Node I/O) |
| [`@game-agent/decision`](../../packages/core/decision/README.md) | `DecisionEngine`, `ModelAdapter` | Bounded single-shot decision engine for behavior-tree `decision` leaves (see [Decision subsystem](decision.md)) |
| [`@game-agent/agent`](../../packages/core/agent/README.md) | `ctx.agents` (`AgentRegistry`) | Live agent handle registry, factory delegation, initiator scope, and `agent/*` lifecycle events |
| [`@game-agent/agent-default-model`](../../packages/core/agent-default-model/README.md) | `ctx.agentDefaultModel` | Shared fallback model selection across agent entry points |
| [`@game-agent/agent-loop`](../../packages/core/agent-loop/README.md) | `ctx.agentLoop` (`AgentLoop`), `ProposalHost` (`./proposals`) | Drives sessions, model requests, and tool dispatch. NPC turns collect proposals for game-side validation. |
| [`@game-agent/scope`](../../packages/core/scope/README.md) | `Scope`, `ScopedLayers` | Opaque per-agent/per-preset scope identity tagging and scope-filtered event routing |
| [`@game-agent/session`](../../packages/core/session/README.md) | `ctx.sessions` (`SessionStore`) | Append-only event-sourced session log and derived LLM message history |
| [`@game-agent/system-prompt`](../../packages/core/system-prompt/README.md) | `ctx.systemPrompt` | Ordered section registry, dynamic context injection, and tool schema assembly |
| [`@game-agent/tools`](../../packages/core/tools/README.md) | `ctx.tools` (`ToolsService`) | Tool registration (`defineTool`), scoped allow/deny masks, monotonic guards, and native/PTC pipeline dispatch |
| [`@game-agent/tool-executor-native`](../../packages/core/tool-executor-native/README.md) | `NativeToolExecutor` | Direct batch tool execution with concurrency classification (`isConcurrencySafe`) |
| [`@game-agent/tool-executor-ptc`](../../packages/core/tool-executor-ptc/README.md) | `PtcExecutor` | Programmatic tool-calling (`run_code`) executor generating host bindings and SDK prompts |

## Runtime execution cycle (`AgentRuntime.step`)

In headless game-client mode (used by `game-agent simulate`, `game-agent run`, and [`GameAgentHost`](../../packages/boot/app/README.md)), each `step()` performs:

1. Poll the transport when `transport.poll` is present. Reconcile overdue intents through `queryCommand` where supported. An event gap invalidates current facts and forces a fresh observation and early reconciliation. A query failure leaves the command eligible for another query.
2. By default, task admission and concurrent decisions share one cropped `Observation` per step. Refreshing the `<view>.<field>` mirror removes vanished fields. With `observeEveryStep: false`, decisions request observations on demand. A cancelled or superseded read cannot overwrite a newer observation.
3. Tick `TreeRunner` and return the tree status and optional `wakeAt`. Rule actions go through `EgressGateway`. A configured `decision` leaf requests one turn on the NPC's agent and routes validated proposals through the same gateway.
4. When configured, [checkpoint the NPC](../../packages/core/agent-runtime/README.md) with deterministic tree progress, local blackboard values, recoverable evidence, and event position. Each command has a separate write before delivery. A matching tree identity resumes deterministic node state before the first tick. Process-local handles remain protected by the ledger instead of being serialized, and a tree replacement discards only incompatible tree progress.
