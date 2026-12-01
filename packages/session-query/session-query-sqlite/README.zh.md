---
description: "基于可重建 SQLite FTS5 读模型的 ctx.sessionQuery 具体后端实现，支持活体优先会话全文检索。"
kind: "package-reference"
---

# @game-agent/session-query-sqlite

[English](README.md) | 中文

## 概述

`@game-agent/session-query-sqlite` 通过面向活体与持久化会话的可重建 SQLite FTS5 全文索引，实现 `ctx.sessionQuery` 服务。在 Node.js 部署中挂载 `ctx.sessionQuery` 时均应选用本包：配置 `openAt: 'startup'` 或 `'first-search'` 可启用 `searchSessions` 与 `searchEvents`；配置为 `openAt: 'never'`（即 `@game-agent/base` 默认做法）则在不打开 SQLite 的前提下保留精确读取、标题与血缘溯源能力。版本不兼容的派生索引会就地重置，而外来数据库会在任何写入前被直接拒绝。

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

在 profile 配置（`game-agent.patch.yml`）或 kernel（插件内核）上下文中挂载 `@game-agent/session-query-sqlite`，作为 `ctx.sessionQuery` 的服务提供方。

### 何时选用

任何需要 `ctx.sessionQuery` 的 profile（Web 侧栏、subagent 会话分叉、会话导出等）均应挂载本包。无需全文内容检索时配置 `path: ':memory:'` 与 `openAt: 'never'` 即可；需要开启内容检索时应指定专用索引文件 `path` 并将 `openAt` 设为 `'first-search'` 或 `'startup'`。

### 最小配置

以下示例与 `@game-agent/base` 默认配置一致（默认关闭全文检索）；若需启用，改为持久化文件路径并将 `openAt` 调整为 `'first-search'`：

```yaml
- id: session-query-sqlite
  name: '@game-agent/session-query-sqlite'
  config:
    path: ':memory:'
    openAt: never
```

[`src/index.ts`](src/index.ts) 中 `SqliteSessionQueryEngine.Config` 与 `resolveConfig` 校验的配置字段：

| 字段 | 类型 | 默认值 | 约束与语义 |
|---|---|---|---|
| `path` | `string` | 必填 | 非空白文件路径或 `':memory:'`；POSIX 下自动以 `0o700`/`0o600` 仅属主权限创建缺失目录与库文件 |
| `openAt` | `'startup' \| 'first-search' \| 'never'` | `'startup'` | 打开阶段；`'never'` 不导入 `node:sqlite`，检索调用抛出 `SESSION_QUERY_SEARCH_DISABLED` |
| `journalMode` | `'wal' \| 'delete' \| 'truncate' \| 'persist'` | `'wal'` | SQLite 日志模式；仅在校验 application id 与派生表后生效 |
| `defaultLimit` | `number` | `20` | `1..maxLimit` 整数；请求未指定 `limit` 时的默认分页大小 |
| `maxLimit` | `number` | `100` | `1..Number.MAX_SAFE_INTEGER - 1` 整数；允许的最大分页大小（`>= defaultLimit`） |
| `snippetChars` | `number` | `240` | `>= 1` 的整数；`SessionEventSearchHit.snippet` 的最大 Unicode 码点长度 |
| `readWindowMax` | `number` | `50` | 继承自基类的非负整数；`readEvent` 单侧上下文窗口上限 |
| `persistedReadConcurrency` | `number` | `4` | 继承自基类的 `>= 1` 安全整数；`readTitleSnapshots` 并发冷读上限 |
| `preparedSessionCacheSize` | `number` | `5` | 继承自基类的 `>= 1` 安全整数；`observeSession` 缓存的未固定冷观测副本上限 |

此外 `Context` 还声明了可选槽位 `ctx.launcherSessionQueryPath`（`SESSION_QUERY_SQLITE_PATH_KEY = 'launcherSessionQueryPath'`），供启动器传入进程独占索引路径。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明 SQLite 提供方如何隔离非派生数据库、协调活体与持久化增量索引以及完成 FTS5 排序；配置与运行模式见[使用本包](#use-this-package)。

### 设计思路

`openSearchDatabase` 在执行任何写 pragma 前会检查 `PRAGMA application_id`（`0x44534851`）、`PRAGMA user_version`（`8`）与现有用户表集合：版本不匹配的已识别派生索引会清空重建，而其他应用或未识别数据库会直接抛错拒绝。持久表（`persisted_sessions`、FTS5 `persisted_docs`）按修订号索引冷会话；连接私有临时表 `temp.live_sessions` / `temp.live_docs` 按 SHA-256 指纹索引内存活体会话，并在查询时遮蔽同 id 的持久行。所有检索经 `_serialized` 串行执行：`_reconcile` 对 `ctx.sessionPersistence` 与 `ctx.sessions` 最多执行两次一致性观测（`STABLE_OBSERVATION_ATTEMPTS = 2`），在 `BEGIN IMMEDIATE ... COMMIT` 中更新变化会话与代际编号；随后 `quoteFtsData` 将查询词转为惰性 `unicode61` 短语，替换 `\0` 与保留高亮标记（`\uFDD0`、`\uFDD1`），强制执行 `SQLITE_FTS5_OUTER_PREDICATE_LIMIT`（`14`）与 `SQLITE_PORTABLE_VARIABLE_LIMIT`（`32_766`）上限，按 `(match_count DESC, document_length ASC, time DESC, seq DESC)` 排序，并将 base64url 游标绑定到实例 UUID、请求指纹及代际编号。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SqliteSessionQueryEngine` 服务、`Config`、`_reconcile` 增量协调、检索执行与游标编解码 |
| [`src/schema.ts`](src/schema.ts) | `openSearchDatabase`、`SESSION_QUERY_SQLITE_APPLICATION_ID`、`SESSION_QUERY_SQLITE_SCHEMA_VERSION` 与模式重置 |
| [`src/query.ts`](src/query.ts) | 请求规范化、`quoteFtsData`、`sanitizeFtsText`、参数化 SQL 构建与 `makeSnippet` 摘要生成 |
| [`locale/en.json`](locale/en.json) | 英文插件元信息标题（`session-query-sqlite`） |
| [`locale/zh.json`](locale/zh.json) | 中文插件元信息标题 |
| [`tests/sqlite.spec.ts`](tests/sqlite.spec.ts) | 索引增量更新、活体遮蔽、`openAt` 模式、游标失效与防误覆盖测试 |
| [`tests/query.spec.ts`](tests/query.spec.ts) | 查询规范化、谓词上限、转义与摘要截断单元测试 |
| [`tests/load-path.e2e.ts`](tests/load-path.e2e.ts) | 启动器路径注入与真实加载路径端到端测试 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [session-query/ 包分组](../README.zh.md) — 会话查询契约、SQLite 提供方与列表工具总览。
- [@game-agent/session-query](../session-query/README.zh.md) — 继承的 `SessionQueryEngine` 方法、谓词与观测租约。
- [@game-agent/tool-session-list](../tool-session-list/README.zh.md) — 依赖 `ctx.sessionQuery` 元数据的模型列表工具。
- [@game-agent/base](../../bundle/base/README.zh.md) — 默认 `openAt: never` 的基础组合配置。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `@game-agent/session-query-sqlite` 仅作为 `ctx.sessionQuery` 的存储与全文检索后端，不直接注册模型工具、提示词或对话消息。

#### KV Cache 影响

本包不改动模型提示词、工具 schema 或对话历史，对 KV Cache 没有任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

基于当前源码与测试验证的限制如下：

- 全文分词采用 SQLite FTS5 `unicode61` 并将输入整体按短语转义（`quoteFtsData`），因此不支持无空格分词语言（如连续中日韩文本）的子串分词，也不解析 `AND`/`OR`/`NEAR` 等 FTS5 操作符。
- 限制外层 SQL 过滤谓词不超过 `SQLITE_FTS5_OUTER_PREDICATE_LIMIT`（`14`）个、绑定参数不超过 `SQLITE_PORTABLE_VARIABLE_LIMIT`（`32_766`）个，且基于代际锁定的 `LIMIT ? OFFSET ?` 游标会在语料变化后返回 `SESSION_QUERY_STALE_CURSOR`。
- 当活体或持久化快照在观测期间发生并发变动时，`_observeStable` 最多重试一次（`STABLE_OBSERVATION_ATTEMPTS = 2`），仍未稳定则抛出 `SESSION_QUERY_PERSISTENCE_FAILED`。
- 当 `openAt` 为 `'startup'` 或 `'first-search'` 时强依赖 Node.js 内置 `node:sqlite`，且每个服务实例通过单一异步队列串行化索引协调与检索查询。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
