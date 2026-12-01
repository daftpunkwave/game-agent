---
description: "goal 包分组：位于 packages/goal/ 下的事件溯源同会话目标状态、防竞态轮次驱动器、/goal 斜杠命令与模型侧目标工具。"
kind: "package-group"
---

# `goal/` — 同会话目标体系

[English](README.md) | 中文

## 概述

`goal` 包分组实现绑定于单一会话日志的持久化多轮自主目标。`@game-agent/goal` 掌管事件溯源的 `goal/change` 状态、比较并交换（compare-and-set）版本号以及进程本地的延续激活态（`armed` 或 `disarmed`），`@game-agent/goal-round-driver` 则在 agent（智能体）完全停稳（quiescence）时自动调度下一轮延续。人工用户通过 `@game-agent/command-goal` 提供的 `/goal` 命令控制目标，模型通过 `@game-agent/tool-goal` 中带权限校验的工具读取或结算目标。所有持久化目标状态均直接保存在所属会话日志内，不依赖外部伴随数据库。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

本分组包含四个插件包，按服务与权限边界清晰拆分持久化存储、自动轮次驱动、人工命令与模型工具职责。

| 包目录 | 服务 / 插件 | 职责 |
|---|---|---|
| [`goal/`](goal/README.zh.md) | `ctx.goals`（`GoalService`） | 事件溯源目标投影、比较并交换变更与 `armed`/`disarmed` 运行时激活态 |
| [`goal-round-driver/`](goal-round-driver/README.zh.md) | `goal-round-driver` | 基于 `ctx.agents`、`ctx.goals` 与 `ctx.sessions` 的同会话自动轮次调度器与竞态防护 |
| [`command-goal/`](command-goal/README.zh.md) | `command-goal` | 面向用户的 `/goal` 斜杠命令，支持附件透传与按状态生成的操作提示 |
| [`tool-goal/`](tool-goal/README.zh.md) | `tool-goal` | 面向模型的 `get_goal`、`create_goal` 与 `update_goal` 工具及执行期权限校验 |

<a id="related-documentation"></a>
## 相关文档

- [`@game-agent/agent`](../core/agent/README.zh.md) — 目标插件消费的 agent 注册表、轮次边界与生命周期事件。
- [`@game-agent/session`](../core/session/README.zh.md) — 存储持久化 `goal/change` 事件的仅追加会话日志。
- [会话子系统](../../docs/subsystems/session.zh.md) — 持久化会话存储与回放投影架构。

<a id="dev-note"></a>
## 开发备注

无。
