---
description: "事件溯源会话存储插件（@game-agent/session）：提供仅追加会话事件日志、派生的 SessionSurface 消息历史、fork 种子构造与日志修复工具。"
kind: "package-reference"
---

# @game-agent/session

[English](README.md) | 中文

## 概述

`@game-agent/session` 提供 `ctx.sessions`（`SessionStore`），实现内存态的事件溯源会话日志与派生 LLM 消息历史引擎。默认情况下，会话保留仅追加的 `SessionEvent` 序列及折叠生成的 `SessionSurface` 视图（`deriveMessages()`），并重建 `request/header` 与 `tool-history`。磁盘持久化由外部插件订阅 `session/event` 与 `session/flush` 完成，不耦合在本包内。任何需要读写会话事件、生成消息视图或管理会话生命周期的部署与插件均应选用本包。子路径导出 `./surface` 与 `./types` 使浏览器端无需引入 Node 专属依赖即可消费视图逻辑。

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

在部署中挂载一次 `@game-agent/session`（无配置项），即可向 `AgentLoop`、`SystemPrompt`、投影与持久化插件提供 `ctx.sessions`。

### 适用场景

当需要存储、回放、fork、修复会话事件流或将其派生为 LLM 消息列表时，选用 `@game-agent/session`。浏览器或客户端代码请导入 `@game-agent/session/surface` 或 `@game-agent/session/types`，避免引入包含 `node:path` 的校验模块。

在各轮提案相互独立的场景中，可通过 [`ProposalHost.open()`](../agent-loop/README.zh.md#use-this-package) 为新建并已注册的内存会话启用滚动窗口。`Session.retainedTurns` 限制保留的已结束轮数，当前轮次在结束前始终可用。窗口拒绝持久化、fork、重新挂载、插件消息投影、表面替换以及对先前轮次的引用。请使用未挂载压缩插件的宿主。

`turn/end` 发布后，会话移除过期事件及其派生消息和工具定义。`session.seq` 继续使用绝对序号。快照起始序号可能大于零，读取过期位置时不会返回事件。固定的系统消息在原事件过期后仍保留在 `deriveMessages()` 的开头。已持有旧快照的调用方仍保留相应引用。

### 最小配置

在 Kernel YAML 中挂载 `@game-agent/session`（无 `Config` 配置项）：

```yaml
- id: session
  name: '@game-agent/session'
```

`SessionStore`、`Session`、`SessionEvent` 及 `session/*` 事件约定见 [`src/index.ts`](src/index.ts) 与 [`src/types.ts`](src/types.ts)。历史动作卡片的决策及通知来源元数据仅保留为只读词汇，使既有日志仍能打开；不注册生产者、操作服务或 Client 投影。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明仅追加日志、`SessionSurface` 折叠、fork 种子构造与日志修复机制；使用方式见[使用本包](#use-this-package)。

### 设计概念

`SessionStore`（`ctx.sessions`）按 `SessionId` 管理存活 `Session` 实例。每次 `session.append()` 都会校验事件负载并深度冻结消息（`adoptSessionEvent()`），推进 `SessionSurface`（`foldSurface()` 同时支持追加与压缩/裁剪替换操作），更新 `ToolHistoryProjection` 与 `foldRequestHeader()`，并通过 `@game-agent/scope` 作用域载体派发提交后的 `session/event`。创建流程拆分 `prepare()`/`SessionPreparation` 与 `enter()`/`announce()`，保证 `session/created` 同步监听器抛错时可干净回滚。`buildForkSeed()` 与 `interruptedTurnClosers()` 使用 `TOOL_NOT_STARTED` 或 `TOOL_OUTCOME_UNKNOWN` 修复未闭合轮次与挂起工具调用；`encodeSeqRanges()`/`decodeSeqRanges()` 则用于无损压缩 `sourceEventSeqs` 元数据。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SessionStore`（`ctx.sessions`）、`Session`、`adoptSessionEvent()` 与 `session/*` 事件 |
| [`src/surface.ts`](src/surface.ts) | 浏览器安全的 `SessionSurface`、`SurfaceManager`、`foldSurface()` 与 `deriveEventMessage()` |
| [`src/types.ts`](src/types.ts) | `SessionId`、`SessionSeq`、`SessionHeader`、`SessionEventMap` 与 `PluginRecord` |
| [`src/fork.ts`](src/fork.ts) | 为派生会话构造已修复前缀种子的 `buildForkSeed()` |
| [`src/fork-error.ts`](src/fork-error.ts) | `SessionForkError`（`SESSION_NOT_FOUND` 等） |
| [`src/repair.ts`](src/repair.ts) | `interruptedTurnClosers()`、`openTurnClosers()` 与 `ToolCallRecovery` |
| [`src/request-header.ts`](src/request-header.ts) | `canonicalHeader()`、`headerEquals()` 与 `foldRequestHeader()` |
| [`src/tool-history.ts`](src/tool-history.ts) | 重建历史工具定义的 `ToolHistoryProjection` |
| [`src/validation.ts`](src/validation.ts) | `validateSessionLog()`、`checkSessionLog()` 与 `buildSessionHeader()` |
| [`src/preparation.ts`](src/preparation.ts) | 宣告前管理未发布会话的 `SessionPreparation` |
| [`src/seq-ranges.ts`](src/seq-ranges.ts) | 无损编码序号区间的 `encodeSeqRanges()` 与 `decodeSeqRanges()` |
| [`src/known-event-types.ts`](src/known-event-types.ts) | 自动生成的 `KNOWN_SESSION_EVENT_TYPES` 与 `MESSAGE_PROJECTION_EVENT_TYPES` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/core/`](../README.zh.md) — 运行时与循环包分组总览。
- [会话子系统](../../../docs/subsystems/session.zh.md) — 端到端会话存储、持久化与投影架构。
- [`@game-agent/agent-loop`](../agent-loop/README.zh.md) — 向 `Session` 追加轮次、请求与消息事件的主要消费方。
- [`@game-agent/session-persistence`](../../session/session-persistence/README.zh.md) — 订阅 `session/event` 与 `session/flush` 的磁盘持久化插件。

-----

<a id="model-experience"></a>
## 模型体验

### `Session.deriveMessages()` 与 `SessionSurface`

#### 模型看到什么

`deriveMessages()` 将当前活跃的 `SessionSurface` 投影为有序的 LLM 消息列表（`system`、`developer`、`user`、`assistant` 与 `tool`），跳过已被压缩或替换的源事件，同时保持 `ToolHistory` 与规范 `request/header` 对齐。

#### Token 影响

在仅追加模式下，token 消耗随轮次线性增长；当压缩（compaction）或裁剪插件追加替换表面事件（`SurfaceOp`）后，历史消息范围会被精简摘要或裁剪占位取代。

#### KV Cache 影响

常规事件追加不会改动既有 `SessionSurface` 节点，可完整保留 KV Cache 前缀；仅当执行表面替换操作（如压缩、系统段落退役或替代）时才会使对应前缀范围失效。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了内存事件日志与磁盘持久化解耦的架构边界：

- **不内置磁盘持久化**：`SessionStore` 仅在内存中保存会话；跨重启留存与恢复日志必须依赖订阅 `session/event` 与 `session/flush` 的持久化插件（如 `@game-agent/session-persistence`）。
- **`session/created` 仅支持同步否决**：`session/created` 监听器可通过同步抛错回滚入库，但返回被拒绝的 Promise 仅会记录日志而无法事后撤销创建。
- **根入口包含 `node:path`**：[`src/validation.ts`](src/validation.ts) 导入了 `node:path`，浏览器端调用方必须改用 `@game-agent/session/surface` 或 `@game-agent/session/types`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
