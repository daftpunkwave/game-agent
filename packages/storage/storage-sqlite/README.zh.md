---
description: "基于 node:sqlite DatabaseSync 的 SQLite KV 存储后端（SqliteStorageBackend），在指定路径或 :memory: 上按表行存储单元数据。"
kind: "package-reference"
---

# `@game-agent/storage-sqlite`

[English](README.md) | 中文

## 概述

`@game-agent/storage-sqlite` 在 `ctx.storage` 上注册名为 `'sqlite'` 的 `SqliteStorageBackend` 并提供 `storage.backend.sqlite`。它基于 Node 内置 `node:sqlite`（`DatabaseSync`），将单元版本存在 `units` 表、全局单例存在 `unit_globals` 表，并将各表记录作为 `(key TEXT PRIMARY KEY, value TEXT NOT NULL)` 存入 `u_<unit>_<table>` `STRICT` 表。支持 `:memory:` 或仅限属主权限的磁盘文件（目录 `0o700`、文件 `0o600`）、可配置的 `journalMode`（`wal`、`delete`、`truncate`、`persist`）及事务性批量删除，并在回滚失败时毒化隔离后端。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

将 `storage-sqlite` 与 `@game-agent/storage` 一同挂载，传入数据库 `path`（或 `':memory:'`），并在 `@game-agent/storage-domain` 中将域路由至 `'sqlite'`。

<a id="when-to-choose-it"></a>
### 何时选用

当希望以单文件承载多个单元、允许非路径安全的任意键名或需要单事务批量删除时选用本包。若需要人类可读的 JSON 文档或 `per-record` `backupRecord` 隔离恢复，请选用 [`@game-agent/storage-json`](../storage-json/README.zh.md)。

<a id="minimal-configuration"></a>
### 最小配置

在 `game-agent.patch.yml` 中挂载；[`src/index.ts`](src/index.ts) 中 `path` 为必填项，`journalMode` 默认为 `'wal'`：

```yaml
- id: storage-sqlite
  name: '@game-agent/storage-sqlite'
  config:
    path: !!js gameAgentHomePath('storages/storage.db')
    journalMode: wal
```

| 字段 | 类型 | 默认值 | 约束与说明 |
|---|---|---|---|
| `path` | `string` | 必填 | SQLite 文件路径（新建目录 `0o700`、新建文件 `0o600`）或 `':memory:'` |
| `journalMode` | `'wal' \| 'delete' \| 'truncate' \| 'persist'` | `'wal'` | SQLite `PRAGMA journal_mode`；网络挂载磁盘应选用 `delete`、`truncate` 或 `persist` |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何实现上述行为；可观测的外部约定见[使用本包](#use-this-package)。

<a id="design-concept"></a>
### 设计思路

在 `src/schema.ts` 中，`openDatabase` 先创建缺失父目录（`0o700`）并以 `wx` `0o600` 独占创建新数据库文件，开启 `PRAGMA foreign_keys = ON` 与指定 `journalMode`，检查 `PRAGMA user_version` 是否匹配 `STORAGE_SQLITE_SCHEMA_VERSION`（`1`），建好 `units` 与 `unit_globals` 后再写入 `user_version`。在 `src/index.ts` 中，`SqliteStorageBackend` 同步占位打开中单元以拦截重复打开，校验单元 `version` 与 `compatibleVersions`，并按需创建 `u_<unit>_<table>` `STRICT` 表。在 `src/unit.ts` 中，`SqliteKvUnit` 预编译增删查语句，将读取行装入空原型映射（规避 `__proto__` 污染），在 `BEGIN IMMEDIATE` / `COMMIT` 事务中提交批量删除与首次旧版本升级戳记，并在 `ROLLBACK` 失败时向后端记录 `StorageError('unknown-state')`。

<a id="source-map"></a>
### 源码导览

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、`Config`、`SqliteStorageBackend` 与注册 `'sqlite'` 的 `apply` |
| [`src/schema.ts`](src/schema.ts) | `STORAGE_SQLITE_SCHEMA_VERSION`（`1`）、`JournalMode`、`openDatabase` 与 `recordTableName` |
| [`src/unit.ts`](src/unit.ts) | `SqliteKvUnit` 预编译语句、事务提交与回滚失败隔离处理 |
| [`locale/en.json`](locale/en.json) | 英文后端元数据 |
| [`locale/zh.json`](locale/zh.json) | 简体中文后端元数据 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/storage`](../storage/README.zh.md) — `KvFacet`、`KvUnit` 与 `StorageError` 约定。
- [`@game-agent/storage-domain`](../storage-domain/README.zh.md) — 路由至 `'sqlite'` 并串行化写入的域数据层。
- [`@game-agent/storage-json`](../storage-json/README.zh.md) — 注册名为 `'json'` 的可读 JSON 文件后端。

-----

<a id="model-experience"></a>
## 模型体验

无直接或间接影响：`SqliteStorageBackend` 仅通过 `node:sqlite` 为存储消费方持久化不透明 JSON 行，不触及模型提示词、工具或 `SessionSurface`。

#### KV Cache 影响

SQLite 读写完全运行在宿主存储层内部，不影响模型 KV Cache 前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts)、[`src/schema.ts`](src/schema.ts) 与 [`src/unit.ts`](src/unit.ts) 源码核验的当前边界：

- `Config.path` 为必填项，且 `SqliteKvUnit` 未实现 `backupRecord`，因此 `storage-domain` 的 `invalidRecords: 'backup-and-skip'` 会退回至抛出 `invalid-record`。
- 任何 `PRAGMA user_version` 非 `0` 且不等于 `STORAGE_SQLITE_SCHEMA_VERSION`（`1`）的库文件都会直接报 `version-mismatch`，不提供自动原地迁移。
- `Config` 明确禁用 `memory` 与 `off` 日志模式；不支持 WAL 共享内存的网络文件系统必须显式选择 `delete`、`truncate` 或 `persist`。
- 若事务 `ROLLBACK` 本身失败，整个 `SqliteStorageBackend` 会永久进入 `unknown-state`，在关闭重建前拒绝所有打开与单元操作。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
