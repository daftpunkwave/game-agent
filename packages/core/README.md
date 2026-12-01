---
description: "The core package group: AgentRuntime and DecisionEngine for headless game clients plus the modular kernel agent loop, sessions, tools, system prompt, and scope under packages/core/."
kind: "package-group"
---

# core/ — Game Runtime & Modular Agent Loop

English | [中文](README.zh.md)

## Summary

The `core` package group houses two cooperating pillars under `packages/core/`: the cognition-boundary game client runtime (`@game-agent/agent-runtime` and `@game-agent/decision`) and the Kernel plugin agent loop (`@game-agent/agent`, `@game-agent/agent-default-model`, `@game-agent/agent-loop`, `@game-agent/scope`, `@game-agent/session`, `@game-agent/system-prompt`, `@game-agent/tools`, `@game-agent/tool-executor-native`, and `@game-agent/tool-executor-ptc`). Layer boundaries forbid direct Node I/O in `@game-agent/agent-runtime` and `@game-agent/decision`, keeping them deterministic and transport-agnostic.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

These eleven packages split pure headless game-client orchestration libraries from Kernel-hosted session, prompt, tool, and loop services.

| Package | Kind | Role |
|---|---|---|
| [`agent-runtime/`](agent-runtime/README.md) | `package-library` | `AgentRuntime` headless game client wiring gateways, inbox, ledger, tree runner, and decisions |
| [`decision/`](decision/README.md) | `package-library` | `DecisionEngine` and `ModelAdapter` single-shot bounded AI decision engine |
| [`scope/`](scope/README.md) | `package-library` | `Scope`, `ScopedLayers`, and scope-filtered event carriers (`@game-agent/scope`) |
| [`agent/`](agent/README.md) | `package-reference` | `ctx.agents` (`AgentRegistry`), factory delegation, initiator scope, and `agent/*` events |
| [`agent-default-model/`](agent-default-model/README.md) | `package-reference` | `ctx.agentDefaultModel` shared fallback model selection |
| [`agent-loop/`](agent-loop/README.md) | `package-reference` | `ctx.agentLoop` (`AgentLoop`) concrete React-loop driver and agent factory |
| [`session/`](session/README.md) | `package-reference` | `ctx.sessions` (`SessionStore`) append-only event log, surface, and derived message history |
| [`system-prompt/`](system-prompt/README.md) | `package-reference` | `ctx.systemPrompt` (`SystemPrompt`) ordered prompt sections, runtime context, and tool schemas |
| [`tools/`](tools/README.md) | `package-reference` | `ctx.tools` (`ToolsService`) tool registry, scoped restrictions, guards, and pipeline |
| [`tool-executor-native/`](tool-executor-native/README.md) | `package-reference` | `NativeToolExecutor` direct batch execution plugin |
| [`tool-executor-ptc/`](tool-executor-ptc/README.md) | `package-reference` | `PtcExecutor` programmatic tool-calling (`run_code`) plugin and TypeScript SDK generator |

<a id="related-documentation"></a>
## Related documentation

- [Core Subsystem](../../docs/subsystems/core.md) — overview of the two pillars and `AgentRuntime.step` cycle.
- [Decision Subsystem](../../docs/subsystems/decision.md) — bounded decision contracts and `ModelAdapter` ports.
- [Architecture](../../docs/architecture.md) — end-to-end architecture across protocol, behavior, and core layers.

<a id="dev-note"></a>
## Dev Note

None.
