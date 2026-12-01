---
description: "core 包分组：位于 packages/core/ 下的无头游戏客户端 AgentRuntime 与 DecisionEngine，以及微内核 agent loop、会话、工具、系统提示词与作用域。"
kind: "package-group"
---

# `core/` — 游戏运行时与模块化 Agent Loop

[English](README.md) | 中文

## 概述

`core` 包分组在 `packages/core/` 下承载两大协同支柱：面向无头游戏客户端的认知编排运行时（`@game-agent/agent-runtime` 与 `@game-agent/decision`），以及基于微内核的模块化 agent loop（智能体循环）插件族（`@game-agent/agent`、`@game-agent/agent-default-model`、`@game-agent/agent-loop`、`@game-agent/scope`、`@game-agent/session`、`@game-agent/system-prompt`、`@game-agent/tools`、`@game-agent/tool-executor-native` 与 `@game-agent/tool-executor-ptc`）。分层边界严格禁止 `@game-agent/agent-runtime` 与 `@game-agent/decision` 直接执行 Node I/O，从而保持确定性与传输无关性。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

本分组包含十一个包，分别承担无头游戏客户端编排纯库与微内核托管的会话、提示词、工具及循环服务。

| 包目录 | 类型 | 职责 |
|---|---|---|
| [`agent-runtime/`](agent-runtime/README.zh.md) | `package-library` | `AgentRuntime` 无头游戏客户端运行时，串联网关、收件箱、账本、行为树与决策引擎 |
| [`decision/`](decision/README.zh.md) | `package-library` | `DecisionEngine` 与 `ModelAdapter` 单次有界 AI 决策引擎 |
| [`scope/`](scope/README.zh.md) | `package-library` | `Scope`、`ScopedLayers` 与按作用域路由的事件载体原语 |
| [`agent/`](agent/README.zh.md) | `package-reference` | `ctx.agents`（`AgentRegistry`）、工厂委托、发起方作用域与 `agent/*` 事件 |
| [`agent-default-model/`](agent-default-model/README.zh.md) | `package-reference` | `ctx.agentDefaultModel` 共享默认模型选择配置服务 |
| [`agent-loop/`](agent-loop/README.zh.md) | `package-reference` | `ctx.agentLoop`（`AgentLoop`）具体 React-loop 驱动器与 agent 工厂 |
| [`session/`](session/README.zh.md) | `package-reference` | `ctx.sessions`（`SessionStore`）仅追加事件日志、表面视图与派生消息历史 |
| [`system-prompt/`](system-prompt/README.zh.md) | `package-reference` | `ctx.systemPrompt`（`SystemPrompt`）有序提示词段落、动态上下文与工具 schema 注册表 |
| [`tools/`](tools/README.zh.md) | `package-reference` | `ctx.tools`（`ToolsService`）工具注册、作用域限制、守卫与执行流水线 |
| [`tool-executor-native/`](tool-executor-native/README.zh.md) | `package-reference` | `NativeToolExecutor` 原生批量工具执行插件 |
| [`tool-executor-ptc/`](tool-executor-ptc/README.zh.md) | `package-reference` | `PtcExecutor` 程序化工具调用（`run_code`）执行插件与 TypeScript SDK 生成器 |

<a id="related-documentation"></a>
## 相关文档

- [核心编排子系统](../../docs/subsystems/core.zh.md) — 两大支柱概览与 `AgentRuntime.step` 执行周期。
- [有界决策子系统](../../docs/subsystems/decision.zh.md) — 有界决策约定与 `ModelAdapter` 端口。
- [系统架构](../../docs/architecture.zh.md) — 贯穿协议、行为树与核心层的端到端架构。

<a id="dev-note"></a>
## 开发备注

无。
