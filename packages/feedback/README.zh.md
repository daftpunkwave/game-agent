---
description: "feedback 包分组：会话级 /feedback 命令与 Remote 服务，以及支持乐观并发控制的单条助手消息评分与备注。"
kind: "package-group"
---

# `feedback/` — 会话与消息反馈

[English](README.md) | 中文

## 概述

`feedback` 分组用于在不影响模型提示词与 `session.surface` 的前提下采集人工针对会话的评分、分类与文本备注。`@game-agent/command-feedback` 通过 `/feedback` 命令、`recordFeedback` 与 `ctx.sessionFeedback` 写入会话级 `feedback/record` 事件。`@game-agent/message-feedback` 提供 `ctx.messageFeedback`，支持在活跃会话与冷持久化会话上带 `ifVersion` 乐观锁校验地查询、写入与删除单条助手消息反馈。两个包均只写入仅日志事件，供下游遥测插件据此判断用户授权。

## 目录

- [包含的包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包含的包

需要 `/feedback` 与会话级备注时挂载 `@game-agent/command-feedback`，需要面向界面或 RPC 管理逐条消息评分时挂载 `@game-agent/message-feedback`：

| 包目录 | 入口 / `ctx` 键 | 职责 |
|---|---|---|
| [`command-feedback/`](command-feedback/README.zh.md) | `ctx.sessionFeedback`、`command-feedback` | 固定 `FEEDBACK_CATEGORIES`、仅日志 `feedback/record` 事件、`sessionFeedback.record` Remote 与 `/feedback <text>` |
| [`message-feedback/`](message-feedback/README.zh.md) | `ctx.messageFeedback` | 支持冷/热会话与 `ifVersion` 并发控制的逐条消息 `list`/`put`/`delete` Remote 服务与 `feedback/committed` 事件 |

<a id="related-documentation"></a>
## 相关文档

- [会话与上下文子系统](../../docs/subsystems/session.zh.md) — 会话日志、遥测授权与交互命令的跨包总览。
- [`@game-agent/session`](../core/session/README.zh.md) — 承载 `feedback/*` 事件的仅追加会话事件存储。
- [`@game-agent/commands`](../interaction/commands/README.zh.md) — 托管 `/feedback` 的斜杠命令注册表。
- [`@game-agent/session-telemetry-otel`](../session/session-telemetry-otel/README.zh.md) — 基于用户反馈授权触发导出的遥测插件。

<a id="dev-note"></a>
## 开发备注

无。
