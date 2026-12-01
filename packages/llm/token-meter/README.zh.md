---
description: "感知回放的 token 用量计量服务（ctx.tokenMeter），基于会话投影追踪上下文压力、累计消耗与构成占比。"
kind: "package-reference"
---

# @game-agent/token-meter

[English](README.md) | 中文

## 概述

`@game-agent/token-meter` 提供 `TokenMeter`（`ctx.tokenMeter`）服务，通过 `inject = ['sessionProjections']` 从持久化会话事件与投影中统一计算提供方实际消耗（`tokenUsage`）以及上下文占用压力（`contextPressure`、`contextBreakdown`）。它协调模型路由专属图片计价（`route-pricing.ts`）、启发式文本估算（`./estimate`）、O(1) 表面折叠以及压缩影子价扣减，保证跨重启回放计量结果严格一致。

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

当自动压缩策略（如 `@game-agent/compaction-basic`）、UI 用量面板或统计视图需要回放一致的 `pressureTokens`、`systemTokens`、`toolsTokens`、`messageTokens` 及逐轮次消耗明细（`./client`）时，选用 `@game-agent/token-meter`。

### 最小配置

`@game-agent/token-meter` 不支持任何配置项（[`src/index.ts`](src/index.ts) 会在传入任意键时报错）：

```yaml
- id: token-meter
  name: '@game-agent/token-meter'
  config: {}
```

子路径包含 `./client`（客户端安全投影类型与 `deriveTurnTokenUsage`）及 `./estimate`（`estimateMessage`、`estimateToolsTokens`）；完整服务 API 见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

为使实时估算与 O(1) 增量投影检查点完全吻合，`@game-agent/token-meter` 在静态 `./estimate`、表面折叠（`surface-fold.ts`、`surface-projection.ts`）与压缩影子价机制间共享同一套固定密度计价函数。确定路由后，`route-pricing.ts` 与 `measurement-projection.ts` 会将附件估算替换为提供方的精确图片/文件价格，同时 `usage-projection.ts` 从 `AssistantStreamRecord` 中提取服务端实际报告的 `TokenUsage` 锚定基准压力。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `TokenMeter` 服务（`ctx.tokenMeter`）、空配置校验、`contextPressure` 与 `measure` |
| [`src/estimate.ts`](src/estimate.ts) | 静态启发式 token 估算（`estimateMessage`、`estimateToolsTokens`、`./estimate`） |
| [`src/usage-projection.ts`](src/usage-projection.ts) 与 [`src/breakdown-projection.ts`](src/breakdown-projection.ts) | `tokenUsage`、`contextPressure` 与 `contextBreakdown` 会话投影定义 |
| [`src/measurement-projection.ts`](src/measurement-projection.ts) 与 [`src/route-pricing.ts`](src/route-pricing.ts) | 断点测量检查点与按路由替换的视觉图片计价 |
| [`src/surface-fold.ts`](src/surface-fold.ts) 与 [`src/surface-projection.ts`](src/surface-projection.ts) | O(1) 表面 token 累加与压缩影子价更新逻辑 |
| [`src/turn-usage.ts`](src/turn-usage.ts) 与 [`src/client.ts`](src/client.ts) | 单轮次用量派生及面向前端的 `./client` 导出 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`llm/`](../README.zh.md) — LLM 服务与计量包组概览。
- [`@game-agent/compaction`](../../compaction/compaction/README.zh.md) — 基于 `ctx.tokenMeter` 压力信号触发压缩的核心接口。
- [`@game-agent/session-projection`](../../session/session-projection/README.zh.md) — 驱动 token 计量投影的持久化底座。

-----

<a id="model-experience"></a>
## 模型体验

无；`@game-agent/token-meter` 仅被动统计历史日志与请求载体中的 token 消耗供 UI 与压缩器参考，不会向模型注入任何提示词段落或工具。

#### KV Cache 影响

本包只做只读测量统计，完全不改变模型请求内容，对 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

计量精度受限于服务端用量回传与估算模型假设：

- 插件 `Config` 不接受任何配置字段，传入未知键会直接抛出 `TokenMeterConfig: unknown key` 异常。
- 在提供方首次返回真实 `TokenUsage` 之前，上下文压力读数依赖固定密度启发式估算而非目标分词器精确计数。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
