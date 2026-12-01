---
description: "抽象 ctx.sessionQuery 服务定义，提供活体优先读取、观测租约、血缘溯源与独立于后端的过滤辅助能力。"
kind: "package-reference"
---

# @game-agent/session-query

[English](README.md) | 中文

## 概述

`@game-agent/session-query` 定义 `ctx.sessionQuery`（`SessionQueryEngine`）服务契约，用于在活体优先（live-preferred）的逻辑语料上检查、溯源、过滤并检索活跃及持久化会话。当控制器或工具消费 `ctx.sessionQuery`、编写自定义检索后端或复用语义文本抽取（`extractSessionEventText`）与过滤谓词时，应引用本包。精确读取、回放校验、血缘与事件替换链追踪以及带缓存的 `SessionObservation` 租约均由本包直接提供，而 `searchSessions` 与 `searchEvents` 留待具体后端实现。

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

通过注入 `sessionQuery`（`ctx.sessionQuery`）读取、观测、溯源或过滤会话，或在开发具体全文检索提供方时继承 `SessionQueryEngine`。

### 何时选用

`@game-agent/api-session-controller` 与 `@game-agent/tool-session-list` 等消费方应注入 `ctx.sessionQuery` 而非直接访问持久层，以确保内存中的活跃会话自动覆盖磁盘旧版本。由于 `SessionQueryEngine` 为抽象类，运行时须挂载具体提供方（如 `@game-agent/session-query-sqlite`），不能单独挂载本包。

### 最小配置

在提供方中继承 `SessionQueryEngine` 或在消费方声明 `inject = ['sessionQuery']`；基类构造函数接受定义于 [`src/config.ts`](src/config.ts) 的 `Config` 字段：

```ts
import SessionQueryEngine from '@game-agent/session-query'

export const inject = ['sessionQuery']
```

[`src/index.ts`](src/index.ts) 校验的公共配置字段：

| 字段 | 类型 | 默认值 | 约束与语义 |
|---|---|---|---|
| `readWindowMax` | `number` | `50` | 非负整数；限制 `readEvent` 单侧返回的 `before`/`after` 原始事件窗口上限 |
| `persistedReadConcurrency` | `number` | `4` | `>= 1` 的安全整数；控制 `readTitleSnapshots` 并发读取持久化日志的最大并发数 |
| `preparedSessionCacheSize` | `number` | `5` | `>= 1` 的安全整数；`SessionObservationReader` LRU 缓存保留的未固定冷会话恢复副本上限 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明 `SessionQueryEngine` 如何解析活体优先语料、缓存冷观测对象并计算血缘与表面追踪；对外服务契约见[使用本包](#use-this-package)。

### 设计思路

在 `Service.init` 阶段，`SessionQueryEngine` 向 `ctx.sessionProjections` 注册 `sessionListMetadataDefinition`（`key: 'sessionListMetadata'`、`stateVersion: 1`，记录 `{ blank, lastPromptAt }`）。`SessionCorpus` 通过 `ctx.inject(['sessionPersistence'], ...)` 可选绑定持久层，优先读取 `ctx.sessions` 活体会话，调用 `assertSessionHeadersCompatible` 校验头部一致性，并通过 `readColdSessionLog` 在内存中补齐 `interruptedTurnClosers` 而不改写磁盘。`SessionObservationReader` 返回可释放的 `SessionObservation` 租约（`retain()`、`[Symbol.dispose]`），按持久层实例与 `revision` 键控缓存冷恢复对象，并在存在活跃租约（`refs > 0`）期间保护其不被 LRU 淘汰。`extraction.ts`、`documents.ts`、`filters.ts` 与 `tracing.ts` 提供纯函数语义文本抽取、表面分类（`current`、`shadowed`、`log-only`）、防正则注入的文本过滤、祖先/后代血缘图与位置替换链追踪，并将错误归约为 `SessionQueryErrorCode` 封闭枚举的 `SessionQueryError`。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 抽象 `SessionQueryEngine` 服务、`ctx.sessionQuery` 类型扩展与包重导出 |
| [`src/config.ts`](src/config.ts) | `Config`、`SessionQueryErrorCode`、`SessionQueryError` 与默认窗口/缓存常量 |
| [`src/types.ts`](src/types.ts) | 公开记录、过滤、追踪、观测与分页检索类型（`./types` 导出） |
| [`src/corpus.ts`](src/corpus.ts) | `SessionCorpus` 活体优先列表、单会话加载与并发批量 `projectMany` |
| [`src/observation.ts`](src/observation.ts) | `SessionObservationReader` 按修订号键控的 LRU 缓存与可固定观测租约 |
| [`src/cold-read.ts`](src/cold-read.ts) | `readColdSessionLog` 句柄读取器及内存中 `interruptedTurnClosers` 补齐 |
| [`src/list-metadata.ts`](src/list-metadata.ts) | `sessionListMetadataDefinition` 投影定义（`blank`、`lastPromptAt`） |
| [`src/extraction.ts`](src/extraction.ts) | 面向第一方语义事件的 `extractSessionEventText` 抽取函数 |
| [`src/documents.ts`](src/documents.ts) | `buildSessionEventRecords` 与 `buildSessionEventSearchDocuments` 表面分类 |
| [`src/filters.ts`](src/filters.ts) | `filterSessionResults`、`filterSessionEventDocuments`、规范化器与 `compileSessionTextFilter` |
| [`src/tracing.ts`](src/tracing.ts) | `eventRecords`、`currentSurfaceEvents`、`traceEvent` 与 `traceSession` |
| [`src/sources.ts`](src/sources.ts) | `assertSessionHeadersCompatible` 不可变头部一致性校验 |
| [`src/cursor.ts`](src/cursor.ts) | 不透明品牌类型 `SessionSearchCursor` 辅助 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [session-query/ 包分组](../README.zh.md) — 会话查询契约、SQLite 提供方与列表工具总览。
- [@game-agent/session-query-sqlite](../session-query-sqlite/README.zh.md) — 挂载为 `ctx.sessionQuery` 的 SQLite FTS5 检索实现。
- [@game-agent/tool-session-list](../tool-session-list/README.zh.md) — 基于 `ctx.sessionQuery` 元数据的只读模型工具。
- [会话与上下文子系统](../../../docs/subsystems/session.zh.md) — 会话日志格式、投影与持久化 seam。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `@game-agent/session-query` 仅定义 `ctx.sessionQuery` 服务契约、查询辅助函数与类型，不向模型注册任何工具、提示词或对话消息。

#### KV Cache 影响

本包从不向模型请求注入工具定义、系统提示词或消息，对 KV Cache 没有任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

基于当前源码与测试验证的限制如下：

- `SessionQueryEngine` 为抽象类，未实现 `searchSessions` 与 `searchEvents`，运行时必须挂载如 `@game-agent/session-query-sqlite` 等具体提供方。
- `extractSessionEventText` 仅抽取已知的第一方语义字段（`user/message`、`assistant/message`、`tool/call`、`tool/result`、`todo/write`、`turn/end`），忽略 `reasoning` 思考块、轮次/步骤边界事件及未知声明合并扩展事件。
- `SessionCorpus.load` 在读取未挂载的持久化会话前会调用 `persistence.list`，且 `listSessions`、`filterSessions` 与 `traceSession` 会将全量会话记录一次性物化到内存而不做游标分页。
- `readEvent` 将每侧原始相邻事件数量限制在 `readWindowMax`（默认 `50`）以内，超出将抛出 `SESSION_QUERY_INVALID_WINDOW`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
