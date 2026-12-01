---
description: "todo 包分组：面向模型的会话任务清单管理工具，以整表快照事件持久化至会话日志。"
kind: "package-group"
---

# todo/ — 会话待办清单管理

[English](README.md) | 中文

## 概述

`todo/` 包分组目前包含单一插件包 [`@game-agent/tool-todo`](tool-todo/README.zh.md)，用于让 kernel（插件内核）循环中的 agent（智能体）在仅追加（append-only）会话日志中记录多步骤任务进度。该包同时注册 `todo_write` 模型工具与 `todos` 会话投影，使前端界面能够基于实时与回放事件渲染任务清单，而不向派生的 LLM（大语言模型）消息历史插入冗余记录。部署配置需显式决定是否允许多个待办项同时处于 `in_progress` 状态；无归属会话的独立调用无法写入待办状态。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

本分组包含一个同时拥有模型工具与会话投影 schema 的包：

| 包目录 | 职责 |
|---|---|
| [`tool-todo/`](tool-todo/README.zh.md) | 注册 `todo_write` 工具、`todo/write` 会话事件及 `todos` 会话投影 |

<a id="related-documentation"></a>
## 相关文档

- [会话子系统](../../docs/subsystems/session.zh.md) — 涵盖会话层上下文、目标、定时调度与任务清单工具。
- [`@game-agent/session`](../core/session/README.zh.md) — 存储 `todo/write` 事件的仅追加会话日志。
- [`@game-agent/session-projection`](../session/session-projection/README.zh.md) — 托管 `todos` 投影单元的投影注册表。
- [工作区包分组](../README.zh.md) — 仓库分组布局与边界规则。

<a id="dev-note"></a>
## 开发备注

无。
