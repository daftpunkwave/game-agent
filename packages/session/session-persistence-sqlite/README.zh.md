---
description: "基于 node:sqlite 与按帧压缩的事件存储后端（ctx.sessionPersistence），支持组提交与旧版 JSONL 无缝导入。"
kind: "package-reference"
---

# @game-agent/session-persistence-sqlite

[English](README.md) | 中文

## 概述

`@game-agent/session-persistence-sqlite` 基于 Node.js 内置的 `node:sqlite` 模块在 `<root>/.segments/sessions.sqlite` 下实现 [`ctx.sessionPersistence`](../session-persistence/README.zh.md)。它将连续会话事件打包为有界 UTF-8 或 Zstandard 压缩帧（`frameEvents`），结合 `LiveWriteBuffer` 实现高并发组提交与跨进程写租约锁，并支持按需接管导入旧版 `@game-agent/session-persistence-jsonl` 日志。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

### 何时选择

当希望将会话头信息与压缩事件帧集中存储到 SQLite 中，以利用组提交吞吐与按帧随机切片读取性能时，选用 `@game-agent/session-persistence-sqlite` 替代 `@game-agent/session-persistence-jsonl`。

### 最小配置

`@game-agent/session-persistence-sqlite` 在 [`src/index.ts`](src/index.ts) 中继承 `@game-agent/session-persistence-jsonl` 的配置并新增可选 `frameEvents` 参数：

```yaml
- id: session-persistence-sqlite
  name: '@game-agent/session-persistence-sqlite'
  config:
    root: !!js ctx.gameAgentPath('sessions')
    compression: zstd
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `root` | （必填） | 存放 `.segments/sessions.sqlite` 与遗留 JSONL 会话的根目录 |
| `compression` | `'zstd'` | 帧压缩模式（仅当压缩后体积更小时使用 `zstd`，否则存为 UTF-8 JSON 行） |
| `frameEvents` | 后端默认 | 单个 SQLite 事件帧打包的逻辑事件数量上限 |
| `listConcurrency` | `DEFAULT_LIST_CONCURRENCY` | 遗留目录迁移与 `list()` 列举并发限制 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`apply` 在隔离上下文内挂载只用于安全接管遗留 JSONL 会话的 `JsonlSessionPersistence`（`migration.ts`），并将主存储交由 `SqliteSessionPersistence`（`persistence.ts`）。`SqliteStore`（`sqlite.ts`）按 `trace_uuid` 索引记录，`frame.ts` 与 `codec.ts` 负责有界帧压缩编码及严格字段验证，写锁互斥则继续由 `lease.ts` 与 `win32.ts` 跨进程守护。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件 `apply`（`name = 'session-persistence-sqlite'`）、`Config` 与隔离 JSONL 迁移接线 |
| [`src/persistence.ts`](src/persistence.ts) | 实现 `ctx.sessionPersistence` 契约的 `SqliteSessionPersistence` |
| [`src/sqlite.ts`](src/sqlite.ts) | 基于 `node:sqlite` 的 `SqliteStore` 与 `SqliteSessionHandle` |
| [`src/frame.ts`](src/frame.ts) 与 [`src/codec.ts`](src/codec.ts) | 有界帧编码（`FRAME_CODEC_UTF8`/`ZSTD`）及头/事件解码器 |
| [`src/buffer.ts`](src/buffer.ts) 与 [`src/migration.ts`](src/migration.ts) | `LiveWriteBuffer` 组提交缓冲与遗留 JSONL 会话独占导入 |
| [`src/lease.ts`](src/lease.ts)、[`src/paths.ts`](src/paths.ts)、[`src/win32.ts`](src/win32.ts) | 会话工作路径、跨进程租约锁与 Windows 持久化辅助 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话持久化与投影包组概览。
- [`@game-agent/session-persistence`](../session-persistence/README.zh.md) — 共享 `ctx.sessionPersistence` 服务契约。
- [`@game-agent/session-persistence-jsonl`](../session-persistence-jsonl/README.zh.md) — 纯文件替代方案及旧格式数据源。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/session-persistence-sqlite` 仅在 `ctx.sessionPersistence` 背后透明存取压缩事件帧，不影响提示词或工具。

#### KV Cache 影响

本存储后端只改变本地磁盘数据库形态，对提示词前缀及 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

SQLite 事件存储受限于运行时环境与单写者锁约定：

- 依赖支持内置 `node:sqlite` 模块的 Node.js 运行时（`24.22.3+`）及可写的 `Config.root` 目录。
- 继续依赖文件系统级写租约锁（`lease.ts`），同一会话并发打开写入会以 `SessionAlreadyOwnedError` 拒绝。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
