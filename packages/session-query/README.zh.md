---
description: "session-query 包分组：统一的会话读取/溯源/检索服务契约、SQLite FTS5 后端与只读列表工具。"
kind: "package-group"
---

# `session-query/` — 会话读取、溯源与全文检索

[English](README.md) | 中文

## 概述

`session-query/` 包分组为活跃会话与持久化会话提供活体优先（live-preferred）的读取、溯源、过滤与全文检索能力，而无需将冷会话激活加载到 `ctx.sessions` 中。`@game-agent/session-query` 定义 `ctx.sessionQuery` 服务契约与独立于后端的精确读取实现，`@game-agent/session-query-sqlite` 提供基于 SQLite FTS5 的可重建全文检索后端，`@game-agent/tool-session-list` 则为模型注册只读的工作区与会话元数据列表工具。

## 目录

- [包含的包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包含的包

`packages/session-query/` 按能力 seam、具体后端提供方与模型工具插件三层划分职责：

| 包目录 | 职责 | 核心导出 / 接口 |
|---|---|---|
| [`session-query/`](session-query/README.zh.md) | `ctx.sessionQuery` 服务定义，自带精确读取、溯源、过滤与观测租约 | `SessionQueryEngine`、`SessionQueryError`、`SessionObservation` |
| [`session-query-sqlite/`](session-query-sqlite/README.zh.md) | `ctx.sessionQuery` 具体实现，增加 SQLite FTS5 全文检索索引 | `SqliteSessionQueryEngine`、`Config`、`OpenAt` |
| [`tool-session-list/`](tool-session-list/README.zh.md) | 可选模型工具插件，基于头部与缓存元数据列出工作区和会话 | `list_workspace`、`list_session`、`apply` |

<a id="related-documentation"></a>
## 相关文档

- [会话与上下文子系统](../../docs/subsystems/session.zh.md) — 持久化 seam、投影缓存、格式迁移与全文检索体系。
- [@game-agent/session](../core/session/README.zh.md) — 仅追加会话事件日志与表面折叠模型。
- [@game-agent/session-persistence](../session/session-persistence/README.zh.md) — 供冷读取使用的句柄式持久存储 seam。

<a id="dev-note"></a>
## 开发备注

无。
