---
description: "workspace 包分组：持久化工作区实体注册表（ctx.workspaceRegistry）、规范路径归属校验与会话归档/置顶生命周期。"
kind: "package-group"
---

# `workspace/` — 工作区实体注册表

[English](README.md) | 中文

## 概述

`workspace` 分组基于 `@game-agent/storage-domain` 与 `@game-agent/session-persistence` 管理持久化工作区（workspace）实体与会话分组。该组唯一的包（`@game-agent/workspace`）注册 `ctx.workspaceRegistry`（`WorkspaceRegistry`），将规范化目录路径（`fs.realpath`）映射为以稳定 UUID 标识的工作区记录，基于会话头校验会话归属、维护人工排序顺序，并通过 `workspace/session-*` kernel（插件内核）事件协调全局置顶与会话归档状态。

## 目录

- [包含的包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包含的包

将 `@game-agent/workspace` 与 `storageDomain` 及 `sessionPersistence` 一同挂载，以管理工作区记录与会话归属：

| 包目录 | 入口 / `ctx` 键 | 职责 |
|---|---|---|
| [`workspace/`](workspace/README.zh.md) | `ctx.workspaceRegistry`（`WorkspaceRegistry`） | 持久化 `workspace` 域存储、规范路径工作区实体、置顶/归档状态与 `workspace/session-*` 钩子 |

<a id="related-documentation"></a>
## 相关文档

- [执行与沙箱子系统](../../docs/subsystems/execution-and-sandbox.zh.md) — 宿主机执行原语、工作区标识与运行时服务。
- [`@game-agent/storage-domain`](../storage/storage-domain/README.zh.md) — 为 `WorkspaceRegistry` 提供 schema 校验 KV 域存储引擎（`ctx.storageDomain`）。
- [`@game-agent/session-persistence`](../session/session-persistence/README.zh.md) — 在启动引导与归属校验期间读取的持久化会话头存储。
- [`@game-agent/api-workspace-controller`](../api/workspace-controller/README.zh.md) — 面向客户端暴露工作区操作的 Typert Remote 控制器。

<a id="dev-note"></a>
## 开发备注

无。
