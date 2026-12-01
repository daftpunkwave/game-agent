---
description: "基于代文件的 JSONL 持久会话后端（ctx.sessionPersistence），支持 Zstandard 帧压缩、跨进程写租约与自动格式迁移。"
kind: "package-reference"
---

# @game-agent/session-persistence-jsonl

[English](README.md) | 中文

## 概述

`@game-agent/session-persistence-jsonl` 在 `<root>/<project>/<session>/` 目录下以不可变代（generation）文件组织形式实现 [`ctx.sessionPersistence`](../session-persistence/README.zh.md)。它支持 RFC 8878 Zstandard 帧压缩（`zstd` / `none`）、基于 Worker 隔离的 `v0`–`v4` 历史格式迁移、跨进程独占写租约锁（POSIX `flock(2)` / Win32 句柄）、内存写后缓冲以及断裂尾行截断，确保会话日志可安全长期落盘。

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

当部署配置（`@game-agent/base` 默认包含）需要在本地文件系统存储清晰可审计的会话日志时，选用 `@game-agent/session-persistence-jsonl`。若倾向将事件按帧合批存入单一 SQLite 库，则可换用 `@game-agent/session-persistence-sqlite`。

### 最小配置

`@game-agent/session-persistence-jsonl` 在 [`src/index.ts`](src/index.ts) 中强制要求指定 `root` 目录，并支持配置压缩与并发扫描数：

```yaml
- id: session-persistence-jsonl
  name: '@game-agent/session-persistence-jsonl'
  config:
    root: !!js ctx.gameAgentPath('sessions')
    compression: zstd
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `root` | （必填） | 存放按项目/会话组织日志文件的根目录 |
| `compression` | `JsonlCompressionSchema`（`zstd`） | 新追加批次采用的编码模式（`'zstd'` 或 `'none'`） |
| `listConcurrency` | `DEFAULT_LIST_CONCURRENCY` | 列举会话（`list()`）时的有界并发扫描上限 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

每个打开写入的句柄通过 `SessionWriteLease`（在 POSIX 使用 `@game-agent/native-system` 独占 `flock`，在 Windows 使用 `win32.ts`）持有目录写租约，并经 `JsonlHandleStorage`（`storage.ts`）串行化追加操作与批写缓冲。遭遇旧代文件升级时，后端依托 `@game-agent/session-format-catalog` 生成新代文件并在独立 Worker（`worker.ts`、`migration-verifier.ts`）中完成校验；`zstd.ts` 以可追加帧容器在存储接口下透明实现压缩与损坏尾恢复。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `JsonlSessionPersistence` 服务、`Config` schema 与 `apply` 挂载入口 |
| [`src/storage.ts`](src/storage.ts) | 在线写缓冲句柄、单句柄串行链与活跃写者追踪 |
| [`src/generation.ts`](src/generation.ts) | 不可变代文件出版与整代迁移协调机制 |
| [`src/format.ts`](src/format.ts) | 项目/会话安全路径编码与日志文件扫描 |
| [`src/lease.ts`](src/lease.ts) 与 [`src/win32.ts`](src/win32.ts) | 跨进程写租约锁与 Windows 持久化目录出版原语 |
| [`src/zstd.ts`](src/zstd.ts) 与 [`src/zstd-*-decoder.ts`](src/zstd-public-decoder.ts) | 拼接帧 Zstandard 压缩与同步解帧支持 |
| [`src/worker.ts`](src/worker.ts) 与 [`src/migration-verifier.ts`](src/migration-verifier.ts) | 运行在独立 Worker 线程的新代日志物理/逻辑校验器 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话格式、持久化与投影包组概览。
- [`@game-agent/session-persistence`](../session-persistence/README.zh.md) — 共享 `ctx.sessionPersistence` 契约与校验规则。
- [`@game-agent/session-persistence-sqlite`](../session-persistence-sqlite/README.zh.md) — 支持继承迁移 JSONL 会话的 SQLite 存储后端。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/session-persistence-jsonl` 仅在磁盘上管理事件日志与 Zstandard 压缩帧，不添加任何系统提示词或工具。

#### KV Cache 影响

持久化布局与帧压缩完全隔离在 `ctx.sessionPersistence` 背后，对模型 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

磁盘日志存储与跨进程锁遵循严格约束：

- 禁止省略 `Config.root`；目录不存在或不可读会导致插件启动/操作报错。
- 初始化阶段强制校验 `sessionFormatCatalog.currentVersion === SESSION_FORMAT_VERSION`，不匹配则拒绝加载。
- 通过 `SessionWriteLease` 强制同一会话仅允许单个进程写入，并发写冲突会返回 `SessionAlreadyOwnedError`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
