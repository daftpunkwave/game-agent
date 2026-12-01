---
description: "抽象压缩服务 seam（ctx.compaction）、仅日志记录的 compaction/* 会话事件、检查点消息来源辅助函数与表面工具配对边界校验。"
kind: "package-reference"
---

# `@game-agent/compaction`

[English](README.md) | 中文

## 概述

`@game-agent/compaction` 定义了与后端无关的压缩（compaction）服务 seam（通过抽象类 `CompactionEngine` 注册为 `ctx.compaction`）、持久化 `compaction/*` 会话事件、`ManualCompactionError`、`compactCheckpointSource` 以及基于位置的 tool-call 配对平衡校验。具体后端实现自动压力与溢出缩减（`compactIfNeeded`）、空闲手动压缩（`compactNow`）及指定区间压缩（`compactRegion`）。本包不附带具体提供方或配置 schema，单独挂载而不加载后端实现时不会提供可执行压缩逻辑。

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

在编写自定义 `CompactionEngine` 后端、从驱动或命令中调用 `ctx.compaction`，或通过 `@game-agent/compaction/checkpoint` 识别持久化压缩检查点（checkpoint）时使用本包。

<a id="when-to-choose-it"></a>
### 何时选用

当需要开发自定义压缩提供方，或构建必须与 `@game-agent/compaction-basic` 解耦的客户端与消费方时选用本包。若需要开箱即用的 LLM（大语言模型）摘要与 token 计量触发策略，请直接挂载 `@game-agent/compaction-basic`。客户端或线协议代码若需识别 `compact-checkpoint` 消息而不引入 `@game-agent/kernel`，应导入 `@game-agent/compaction/checkpoint` 或 `@game-agent/compaction/types`。

<a id="minimal-configuration"></a>
### 最小配置

挂载具体提供方（如 `@game-agent/compaction-basic`），或继承 `CompactionEngine` 后挂载到 kernel（插件内核）上下文；该抽象服务在 [`src/index.ts`](src/index.ts) 中未声明插件 `Config` schema：

```ts
import { CompactionEngine } from '@game-agent/compaction'
import type { Context } from '@game-agent/kernel'

export default class CustomCompactionEngine extends CompactionEngine {
  constructor(ctx: Context) {
    super(ctx)
  }
  // Implement compactIfNeeded, compactNow, and compactRegion
}
```

核心导出约定：

- `CompactionEngine`（`ctx.compaction`）— 抽象 `Service`，声明 `compactIfNeeded(agent, trigger, signal)`、`compactNow(agent, signal, sourceCommandId?)` 与 `compactRegion(start, end, agent, signal?)`。
- `'compaction/summary-error'` — kernel `waterfall`（瀑布式事件），允许监听器（如 `@game-agent/compaction-image-offload`）在重试失败的摘要请求前同步记录持久化表面修复。
- `toolPairingBalancedBefore(session, seq)` / `toolPairingBalancedAfter(session, seq)` — 带缓存的当前表面顺序校验，防止切分未闭合的 `tool-call` / `tool/result` 配对。
- `compactCheckpointSource(compactionId, sourceCommandId?)` / `isCompactCheckpointSource(source)` — 替代 `user/message` 事件（`kind: 'compact-checkpoint'`）的构造器与类型守卫。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何实现上述行为；可观测的外部约定见[使用本包](#use-this-package)。

<a id="design-concept"></a>
### 设计思路

`CompactionEngine` 将触发策略、摘要方式与 token 计量从 `@game-agent/command-compact`、`@game-agent/agent-loop` 等调用方隔离。`src/types.ts` 向 `SessionEventMap` 合并了 4 个不带 `surfaceOp` 的仅日志事件（`compaction/start`、`compaction/summary`、`compaction/end`、`compaction/prune`），从而持久记录锁、输入与影子价格，同时让替代消息通过显式 `replace` 操作进入 `session.surface`。由于压缩会改写表面位置并使可见 `seq` 不再单调，`src/tool-pairing.ts` 在 `WeakMap<Session, BalanceCache>` 中按 `replaceGeneration` 缓存完全基于当前表面顺序推导的平衡状态。

<a id="source-map"></a>
### 源码导览

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `CompactionEngine` 服务（`ctx.compaction`）、`ManualCompactionError` 与 `compaction/summary-error` 事件 |
| [`src/types.ts`](src/types.ts) | `CompactionResult` 与 `compaction/start`、`summary`、`end`、`prune` 的 `SessionEventMap` 扩展 |
| [`src/checkpoint.ts`](src/checkpoint.ts) | 无 kernel 依赖的 `./checkpoint` 子路径，导出 `compactCheckpointSource` 与 `isCompactCheckpointSource` |
| [`src/tool-pairing.ts`](src/tool-pairing.ts) | 按表面位置增量维护的 `toolPairingBalancedBefore` 与 `toolPairingBalancedAfter` 校验 |
| [`src/brand.ts`](src/brand.ts) | 品牌化类型 `CompactionId` 与构造函数 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/compaction-basic`](../compaction-basic/README.zh.md) — 基于 `ctx.tokenMeter` 与 LLM 摘要的默认 `CompactionEngine` 实现。
- [`@game-agent/command-compact`](../command-compact/README.zh.md) — 构建在 `ctx.compaction.compactNow` 之上的 `/compact` 人工命令。
- [`@game-agent/compaction-image-offload`](../compaction-image-offload/README.zh.md) — 监听 `compaction/summary-error` 修复 `IMAGE_OFFLOAD_REQUIRED` 错误。
- [`@game-agent/session`](../../core/session/README.zh.md) — 底层的 `Session`、`SessionSurface` 与 `replace` 语义。

-----

<a id="model-experience"></a>
## 模型体验

间接通过具体 `CompactionEngine` 提供方以及带有 `compactCheckpointSource` 标记的替代 `user/message` 节点生效；该抽象 seam 本身不向模型添加任何提示词、工具或 `SessionSurface` 节点，其 `compaction/*` 会话事件也仅存于日志。

#### KV Cache 影响

本包不直接构造模型请求；KV Cache 是否失效或复用前缀完全取决于具体 `CompactionEngine` 后端如何组织摘要调用与替代 `user/message` 边界。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/`](src/index.ts) 源码核验的当前压缩 seam 边界：

- `CompactionEngine` 是抽象 `Service` 基类；仅加载 `@game-agent/compaction` 而不挂载具体提供方时，不会在 `ctx.compaction` 上提供可执行实现。
- `toolPairingBalancedBefore` 与 `toolPairingBalancedAfter` 按当前表面顺序增量校验，若遇到缺少前置未闭合 `tool-call` 的 `tool/result` 或日志中缺失的表面 seq，会直接抛错而不会自动修复。
- 由于 `compaction/summary` 与 `compaction/prune` 不携带 `surfaceOp`，纯表面 token 计费消费方依赖提供方在写入计量事件后立即同步追加 `replace` 事件。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
