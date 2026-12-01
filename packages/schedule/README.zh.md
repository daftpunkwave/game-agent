---
description: "schedule 包分组：位于 packages/schedule/ 下的宿主级持久化定时提醒服务与面向模型的定时调度工具。"
kind: "package-group"
---

# `schedule/` — 宿主级定时任务

[English](README.md) | 中文

## 概述

`schedule` 包分组提供跨会话的宿主级持久化定时提醒与周期性任务投递能力。`@game-agent/schedule` 提供 `ctx.schedule`（`ScheduleService`），负责通过 `@game-agent/storage-domain` 持久化任务表、解析 RFC 5545 `rrule` 与兼容时间格式、驱动单定时器调度并维护投递历史保留窗口；`@game-agent/tool-schedule` 向顶层模型暴露 `schedule_create`、`schedule_list`、`schedule_view` 与 `schedule_edit` 工具，并附带授权指引与 subagent 拒绝检查。任务独立于单个会话存活，可投递至现有或新建会话，并在目标会话归档停止时自动清理。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

本分组包含两个插件包，分别负责宿主级持久化定时调度与面向模型的工具注册及作用域过滤。

| 包目录 | 服务 / 插件 | 职责 |
|---|---|---|
| [`schedule/`](schedule/README.zh.md) | `ctx.schedule`（`ScheduleService`） | 宿主级持久化提醒存储、`ScheduleRuntime` 定时器、`@Remote` 接口与归档准入钩子 |
| [`tool-schedule/`](tool-schedule/README.zh.md) | `tool-schedule` | 面向模型的 `schedule_create`、`schedule_list`、`schedule_view` 与 `schedule_edit` 工具及 `tool:schedule` 指引 |

<a id="related-documentation"></a>
## 相关文档

- [`@game-agent/storage-domain`](../storage/storage-domain/README.zh.md) — 支撑 `scheduleDomain` 的持久化数据表存储服务。
- [`@game-agent/agent`](../core/agent/README.zh.md) — 存活 agent 注册表及提醒投递目标接口。
- [`@game-agent/session`](../core/session/README.zh.md) — 接收定时提醒消息与变更通知的会话日志。

<a id="dev-note"></a>
## 开发备注

无。
