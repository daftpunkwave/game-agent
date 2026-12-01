---
description: "由 token 计量驱动的 BasicCompactionEngine 后端，支持基于前缀缓存复用的自动压力、模型切换、上下文溢出及空闲手动 LLM 摘要压缩。"
kind: "package-reference"
---

# `@game-agent/compaction-basic`

[English](README.md) | 中文

## 概述

`@game-agent/compaction-basic` 实现了 `ctx.compaction`（`BasicCompactionEngine`），利用 `ctx.tokenMeter` 完成压力评估、保留预算与体积缩减校验，并通过 `ctx.llm.stream` 执行单次对话摘要。当 `auto` 启用时，它在 step 间（`agent/pre-step`）、模型切换前（`agent/request`）以及 `CONTEXT_WINDOW_EXCEEDED` 错误后（`agent/request-error`）自动触发压缩，并在挂载时优先调用 `ctx.toolResultPruner`。它还通过 `compactNow` 响应空闲状态下的 `/compact` 手动请求。压力触发要求路由目标模型声明正整数 `contextWindow`。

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

将 `BasicCompactionEngine` 与 `@game-agent/llm`、`@game-agent/token-meter`、`@game-agent/session` 及 `@game-agent/session-projection` 一起挂载；若希望在 LLM（大语言模型）摘要前先截断超限工具输出，可一并挂载 `@game-agent/compaction-tool-result-pruner`。

<a id="when-to-choose-it"></a>
### 何时选用

当你需要基于阈值的历史保留、按模型覆盖策略（`modelPolicies`）、复用 KV Cache 的 LLM 摘要以及上下文溢出恢复时，选用 `@game-agent/compaction-basic` 作为标准 `ctx.compaction` 后端。仅当需要非 LLM 模板摘要或远程摘要端点时，才需替换或继承覆盖 `BasicCompactionEngine.summarize`。

<a id="minimal-configuration"></a>
### 最小配置

在 `game-agent.patch.yml` 中挂载（所有字段均为可选，默认值见 [`src/config.ts`](src/config.ts) 与 [`src/types.ts`](src/types.ts)）：

```yaml
- id: compaction-basic
  name: '@game-agent/compaction-basic'
  config:
    thresholdRatio: 0.8
    retainRatio: 0.16
    auto: true
```

| 字段 | 类型 | 默认值 | 约束与说明 |
|---|---|---|---|
| `thresholdRatio` | `number` | `0.8` | 区间 `(0, 1]` 内的数值；上限受 `contextWindow - reservedCompletionTokens - headroomTokens` 约束 |
| `headroomTokens` | `number` | `65536` | 在预留输出 token 之外额外保留的非负整数余量 |
| `retainRatio` | `number` | `0.16` | 区间 `(0, 1]` 内的数值；与 `retainTokens` 互斥且须 `< thresholdRatio` |
| `retainTokens` | `number` | `undefined` | 非负整数绝对尾部保留预算；与 `retainRatio` 互斥 |
| `summarizationProvider` | `string` | `''` | 必须与 `summarizationModel` 成对设置（均为空字符串时继承对话路由） |
| `summarizationModel` | `string` | `''` | 必须与 `summarizationProvider` 成对设置 |
| `maxTokens` | `number` | `headroomTokens` | 正整数摘要生成上限 |
| `compactionRetries` | `number` | `1` | 压缩后仍高于阈值时的非负整数额外重试次数 |
| `maxOverflowRetries` | `number` | `1` | `CONTEXT_WINDOW_EXCEEDED` 后的最大非负整数重试次数（`0` 表示禁用） |
| `modelPolicies` | `ModelCompactPolicyConfig[]` | `[]` | 按精确 `{ provider, model, ...policy }` 覆盖策略；重复目标在加载时失败 |
| `auto` | `boolean` | `true` | 是否挂载 `agent/pre-step`、`agent/status`、`agent/request`、`session/event` 与 `agent/request-error` 监听器 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何实现上述行为；可观测的外部约定见[使用本包](#use-this-package)。

<a id="design-concept"></a>
### 设计思路

`BasicCompactionEngine` 将策略解析（`src/config.ts`）、持久化事务控制（`src/region.ts`）与前缀缓存友好的 LLM 摘要（`src/summarizer.ts`）分层隔离。`selectCompactableRange` 跳过表面索引 `0` 处的 `system/message`，从尾部反向累计直到满足 `retainTokens` 并回退至 `toolPairingBalancedBefore` 平衡边界。`compactSurfaceRegion` 先写入 `compaction/start` 作为持久化锁，执行摘要（并在可恢复错误时触发 `compaction/summary-error` 让图片卸载等插件修复），校验带框架的摘要估计 token 严格小于被遮蔽区间，再提交 `compaction/summary` 与 `replace` `user/message`（`compactCheckpointSource`），最后以 `compaction/end` 解锁。自动压缩要求整个表面保持不变（`whole-surface`），而手动 `compactNow` 在 `agent.runMaintenance` 内仅校验 `selected-span` 稳定性并经 `ctx.sessions.flush` 落盘。

<a id="source-map"></a>
### 源码导览

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `BasicCompactionEngine` 服务、自动压缩监听器与 `compactIfNeeded`/`compactNow`/`compactRegion` |
| [`src/config.ts`](src/config.ts) | 加载期校验、`resolveConfig`、`resolveTargetPolicy`、`resolveCompactSpec` 与 `TargetPressureConfigError` |
| [`src/types.ts`](src/types.ts) | `BasicCompactionConfig`、`ModelCompactPolicyConfig` 与 `LlmRequestPurposeMap['compaction']` 扩展 |
| [`src/region.ts`](src/region.ts) | `selectCompactableRange`、`compactSurfaceRegion`、稳定性校验与持久化锁检查 |
| [`src/summarizer.ts`](src/summarizer.ts) | `summarizeWithLlm`（`purpose: 'compaction'`）与 `frameSummary`（`<compacted-summary>`） |
| [`src/answered-route.ts`](src/answered-route.ts) | 追踪最近一条 `assistant/message` 路由的 `compactionAnsweredRoute` 会话投影 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/compaction`](../compaction/README.zh.md) — `CompactionEngine` seam、`compaction/*` 事件约定与工具配对校验。
- [`@game-agent/compaction-tool-result-pruner`](../compaction-tool-result-pruner/README.zh.md) — 通过 `ctx.get('toolResultPruner')` 调用的可选摘要前裁剪器。
- [`@game-agent/token-meter`](../../llm/token-meter/README.zh.md) — `ctx.tokenMeter` 统一计数与启发式影子定价。
- [`@game-agent/compaction-image-offload`](../compaction-image-offload/README.zh.md) — 在 `compaction/summary-error` 中处理 `IMAGE_OFFLOAD_REQUIRED` 恢复。

-----

<a id="model-experience"></a>
## 模型体验

<a id="model-experience-basic-compaction"></a>
### `BasicCompactionEngine`

#### 模型看到什么

执行摘要时，`summarizeWithLlm` 原样重放当前对话首部的 `system/message`、工具 schema 与待压缩区间的消息，随后在末尾追加包含 `COMPACTION_INSTRUCTION` 的用户消息（要求输出从 `## Primary Request and Intent` 到 `## Critical Context` 共 8 个固定结构小节，并禁止调用工具）。提交后，后续轮次看到被遮蔽区间在 `session.surface` 上被替换为一条带有 `CHECKPOINT_PREAMBLE` 与 `<compacted-summary>...</compacted-summary>` 标签的 `user/message`（`compactCheckpointSource`），首部系统消息与尾部保留原文保持不变。

#### Token 影响

每次摘要发起一次受 `maxTokens` 限制的 `ctx.llm.stream` 辅助请求（`purpose: 'compaction'`），仅当 `framedSummaryTokenCount < shadowedRouteTokenCount` 时才提交替换。后续请求输入 token 数随之减少为紧凑检查点（checkpoint）后的规模。

#### KV Cache 影响

`buildSummarizationInput` 原样保留首部 `system/message`、`requestHeader().tools` 与待摘要前缀消息，仅在末尾追加 `COMPACTION_INSTRUCTION`，从而让辅助摘要请求命中提供方的热 KV Cache 前缀。替换提交后，较早节点变为检查点会使前缀在检查点处重建一次，但首部 `system/message` 与保留尾部在此后的轮次中仍保持缓存对齐。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/config.ts`](src/config.ts)、[`src/index.ts`](src/index.ts) 与 [`src/region.ts`](src/region.ts) 源码核验的当前限制：

- 基于压力的自动压缩要求路由目标模型声明正整数 `contextWindow`，且扣除 `reservedCompletionTokens` 与 `headroomTokens` 后仍有正余量，否则抛出 `TargetPressureConfigError`。
- 区间压缩无法缩减单个过大的保留节点、表面索引 `0` 处的 `system/message` 或请求信封本身；当没有平衡的非空区间可选时，`compactIfNeeded` 返回 `null`（或在模型切换检查及重试耗尽时抛错）。
- `summarizeWithLlm` 在遇到图片输出（`UNSUPPORTED_CONTENT`）、空文本或 `max-tokens` 截断时快速失败，且 `compactSurfaceRegion` 在带框架的检查点未能严格减少估计路由 token 时拒绝提交。
- `compactNow` 要求目标 agent（智能体）处于空闲且无唤醒排队工作（否则抛出 `ManualCompactionError('busy')`），并会在存在无更新 `session/end-seed` 隔断的未闭合 `compaction/start` 锁时拒绝执行。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
