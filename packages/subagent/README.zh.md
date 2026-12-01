---
description: "subagent 包分组：子智能体委派 seam、进程内 spawn/fork 执行后端与模型侧子智能体控制工具。"
kind: "package-group"
---

# `subagent/` — Subagent 委派与控制

[English](README.md) | 中文

## 概述

`subagent` 分组为 **game-agent** 提供父子 agent（智能体）任务委派能力。[`@game-agent/subagent`](subagent/README.zh.md) 定义 `ctx.subagents`（`SubagentRuntime`）服务、作用域生命周期事件、递归深度限制与持久化子目录；[`@game-agent/subagent-spawn-in-process`](subagent-spawn-in-process/README.zh.md) 与 [`@game-agent/subagent-fork-in-process`](subagent-fork-in-process/README.zh.md) 分别实现独立新建与日志分叉子进程内执行器；[`tool-subagent`](tool-subagent/README.zh.md) 与 [`tool-subagent-control`](tool-subagent-control/README.zh.md) 则面向模型暴露委派、发消息与中断工具。

## 目录

- [包列表](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包列表

`packages/subagent/` 下包含五个直属插件包：

| 包目录 | 服务键 / 提供方名称 | 职责 |
|---|---|---|
| [`subagent/`](subagent/README.zh.md) | `ctx.subagents` | Subagent 能力 seam、激活管理器、深度配额、结构化结果捕获与持久目录 |
| [`subagent-spawn-in-process/`](subagent-spawn-in-process/README.zh.md) | `spawn` 提供方 | 在同进程 `ctx.agents` 中创建全新独立会话运行委派子任务 |
| [`subagent-fork-in-process/`](subagent-fork-in-process/README.zh.md) | `fork` 提供方 | 复制父会话日志前缀在同进程运行分叉子智能体 |
| [`tool-subagent/`](tool-subagent/README.zh.md) | — | 注册面向模型的委派工具，支持子模型覆盖与 agent 预设选用 |
| [`tool-subagent-control/`](tool-subagent-control/README.zh.md) | — | 面向模型提供子智能体列表查看、续跑消息发送与中断控制工具 |

<a id="related-documentation"></a>
## 相关文档

- [`packages/`](../README.zh.md) — 工作区包索引与分层规则。
- [`preset/`](../preset/README.zh.md) — 由 `tool-subagent` 选用的 agent 预设包组。
- [执行与沙箱子系统](../../docs/subsystems/execution-and-sandbox.zh.md) — Subagent、后台任务与隔离边界概览。

<a id="dev-note"></a>
## 开发备注

无。
