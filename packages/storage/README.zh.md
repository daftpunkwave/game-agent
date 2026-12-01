---
description: "storage 包分组：存储中枢注册表（ctx.storage）、受 schema 校验的 KV 域层（ctx.storageDomain）以及 JSON 与 SQLite 存储后端。"
kind: "package-group"
---

# `storage/` — 存储中枢、域模型与后端

[English](README.md) | 中文

## 概述

`storage` 分组将底层存储介质后端与受 schema 校验的域语义分层隔离。`@game-agent/storage` 提供 `ctx.storage`（`Storage`）作为命名后端注册表与数据形式挂载中枢，本身不执行任何 I/O。`@game-agent/storage-domain` 挂载 `domain` 形式（`ctx.storage.domain` / `ctx.storageDomain`），提供基于 Zod 的记录校验、同步内存读取、单域串行写链与 `domain/changed` 事件。`@game-agent/storage-json` 与 `@game-agent/storage-sqlite` 分别实现原子化单文件/按记录 JSON 后端与内置 `node:sqlite` KV 后端。

## 目录

- [包含的包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包含的包

将 `@game-agent/storage`、至少一个后端（`@game-agent/storage-json` 或 `@game-agent/storage-sqlite`）以及配置了默认 `backend` 与可选 `routes` 的 `@game-agent/storage-domain` 一同挂载：

| 包目录 | 入口 / `ctx` 键 | 职责 |
|---|---|---|
| [`storage/`](storage/README.zh.md) | `ctx.storage`（`Storage`） | 命名后端注册表、数据形式挂载表、`KvFacet` / `KvUnit` 约定与 `StorageError` |
| [`storage-domain/`](storage-domain/README.zh.md) | `ctx.storage.domain`、`ctx.storageDomain` | `defineDomain` 声明、Zod 校验、单域写链与 `domain/changed` 事件 |
| [`storage-json/`](storage-json/README.zh.md) | `storage-json`（`JsonStorageBackend`） | 格式化 `single` 与 `per-record` JSON 文件 KV 存储，注册名为 `'json'` |
| [`storage-sqlite/`](storage-sqlite/README.zh.md) | `storage-sqlite`（`SqliteStorageBackend`） | 基于 `node:sqlite` `DatabaseSync` 的 KV 后端，注册名为 `'sqlite'` |

<a id="related-documentation"></a>
## 相关文档

- [API、SDK、宿主、引导与组合包](../../docs/subsystems/api-and-sdk.zh.md) — 存储、设置与 profile 组合的跨包总览。
- [`@game-agent/workspace`](../workspace/workspace/README.zh.md) — 基于 `ctx.storageDomain` 构建的持久化 `workspace` 域消费方。
- [`@game-agent/session-projection-cache`](../session/session-projection-cache/README.zh.md) — 采用 `per-record` 布局与 `invalidRecords: 'backup-and-skip'` 的 `session_projcache` 域消费方。

<a id="dev-note"></a>
## 开发备注

无。
