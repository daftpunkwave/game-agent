# Core Subsystem

English | [中文](core.zh.md)

`packages/core/` houses two cooperating pillars: the game-client orchestration engine ([`@game-agent/agent-runtime`](../../packages/core/agent-runtime/README.md) + [`@game-agent/decision`](../../packages/core/decision/README.md)) and the modular kernel agent loop (`@game-agent/agent`, `@game-agent/agent-loop`, `@game-agent/tools`, `@game-agent/system-prompt`, `@game-agent/scope`).

## Packages

| Package | Service / Entry | Responsibility |
|---|---|---|
| [`@game-agent/agent-runtime`](../../packages/core/agent-runtime/README.md) | `AgentRuntime` | Single-agent game runtime wiring `TransportAdapter`, `IngressGateway`, `EgressGateway`, `EventInbox`, `IntentLedger`, `TreeRunner`, and `DecisionEngine` (forbidden from direct Node I/O) |
| [`@game-agent/decision`](../../packages/core/decision/README.md) | `DecisionEngine`, `ModelAdapter` | Bounded single-shot decision engine for behavior-tree `decision` leaves (see [Decision subsystem](decision.md)) |
| [`@game-agent/agent`](../../packages/core/agent/README.md) | `ctx.agents` (`AgentRegistry`) | Live agent handle registry, factory delegation, initiator scope, and `agent/*` lifecycle events |
| [`@game-agent/agent-default-model`](../../packages/core/agent-default-model/README.md) | `ctx.agentDefaultModel` | Shared fallback model selection across agent entry points |
| [`@game-agent/agent-loop`](../../packages/core/agent-loop/README.md) | `ctx.agentLoop` (`AgentLoop`) | Concrete kernel React-loop agent driver coordinating sessions, model requests, and tool dispatch |
| [`@game-agent/scope`](../../packages/core/scope/README.md) | `Scope`, `ScopedLayers` | Opaque per-agent/per-preset scope identity tagging and scope-filtered event routing |
| [`@game-agent/session`](../../packages/core/session/README.md) | `ctx.sessions` (`SessionStore`) | Append-only event-sourced session log and derived LLM message history |
| [`@game-agent/system-prompt`](../../packages/core/system-prompt/README.md) | `ctx.systemPrompt` | Ordered section registry, dynamic context injection, and tool schema assembly |
| [`@game-agent/tools`](../../packages/core/tools/README.md) | `ctx.tools` (`ToolsService`) | Tool registration (`defineTool`), scoped allow/deny masks, monotonic guards, and native/PTC pipeline dispatch |
| [`@game-agent/tool-executor-native`](../../packages/core/tool-executor-native/README.md) | `NativeToolExecutor` | Direct batch tool execution with concurrency classification (`isConcurrencySafe`) |
| [`@game-agent/tool-executor-ptc`](../../packages/core/tool-executor-ptc/README.md) | `PtcExecutor` | Programmatic tool-calling (`run_code`) executor generating host bindings and SDK prompts |

## Runtime execution cycle (`AgentRuntime.step`)

In headless game-client mode (used by `game-agent simulate`, `game-agent run`, and [`GameAgentHost`](../../packages/boot/app/README.md)), each `step()` performs:

1. Poll the transport when `transport.poll` is present and reconcile overdue or `in-doubt` intents via `queryCommand`.
2. Capture a fresh cropped `Observation` when `observeEveryStep` is enabled (or on explicit `observe` calls) and update the `city.*` / view blackboard mirror.
3. Advance `TreeRunner.tick()`, dispatch accepted commands through `EgressGateway`, compute the earliest `nextWakeAt` across timers and active handles, and return cleanly without polling loops.
