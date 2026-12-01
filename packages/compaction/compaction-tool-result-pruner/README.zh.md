---
description: "可回放、无模型的工具结果裁剪服务（ctx.toolResultPruner），保留超限 tool/result 节点的首尾 Unicode 码点并记录 compaction/prune 影子定价。"
kind: "package-reference"
---

# `@game-agent/compaction-tool-result-pruner`

[English](README.md) | 中文

## 概述

`@game-agent/compaction-tool-result-pruner` 提供 `ctx.toolResultPruner`（`ToolResultPruner`），用于在不调用 LLM（大语言模型）的情况下缩减 `session.surface` 上的超限 `tool/result` 节点。当节点内所有 `text` 块的总字符数超出 `thresholdChars` 时，`pruneSession` 先写入经 `ctx.tokenMeter` 计价的 `compaction/prune` 影子价格事件，再追加保留首部 `headChars`、`PRUNE_MARKER` 与尾部 `tailChars` Unicode 码点的 `replace` `tool/result`。非文本块保持原序且不会切分代理对。`ToolResultPruner` 自身不注册轮次监听器，自动触发需依赖 `@game-agent/compaction-basic` 等调用方。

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

将 `ToolResultPruner` 与 `@game-agent/compaction-basic` 一同挂载（或直接调用 `ctx.toolResultPruner.pruneSession(session)`），即可在不发起辅助模型调用的情况下确定性地截断冗长工具输出。

<a id="when-to-choose-it"></a>
### 何时选用

当你希望在触发完整对话摘要前，先对过长工具输出执行可回放、确定性的中间段截断时选用本包。不同于在工具结束时直接截断入库内容的 `@game-agent/spill-policy`，本裁剪器在后续阶段改写 `session.surface` 节点，同时在仅追加日志中完整保留原始记录。

<a id="minimal-configuration"></a>
### 最小配置

在 `game-agent.patch.yml` 中挂载；依赖 `ctx.tokenMeter`（`inject = ['tokenMeter']`），默认值见 [`src/config.ts`](src/config.ts)：

```yaml
- id: tool-result-pruner
  name: '@game-agent/compaction-tool-result-pruner'
  config:
    thresholdChars: 8192
    headChars: 4096
    tailChars: 1024
```

| 字段 | 类型 | 默认值 | 约束与说明 |
|---|---|---|---|
| `thresholdChars` | `number` | `8192` | 正整数；所有文本块总 Unicode 码点超出该值时触发裁剪 |
| `headChars` | `number` | `4096` | 非负整数，保留的首部 Unicode 码点数 |
| `tailChars` | `number` | `1024` | 非负整数，保留的尾部 Unicode 码点数；须满足 `headChars + marker + tailChars <= thresholdChars` |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何实现上述行为；可观测的外部约定见[使用本包](#use-this-package)。

<a id="design-concept"></a>
### 设计思路

在 `src/config.ts` 中，`resolveConfig` 校验允许的键名并保证 `headChars + codePointLength(PRUNE_MARKER) + tailChars <= thresholdChars`，确保每次替换严格小于原长且落入 `thresholdChars` 内（其中 `PRUNE_MARKER` 为 `'\n\n[... tool result middle pruned ...]\n\n'`）。`ToolResultPruner.pruneContent` 通过 `Array.from` 拆分每个 `text` 块以避免在 UTF-16 代理对中间切断，在原位置保留非文本块，并在被移除区间处插入一次 `PRUNE_MARKER`。`pruneSession` 先对 `session.surface.nodes` 拍取快照（snapshot），随后针对每个超限 `tool/result` 同步追加一条 `compaction/prune` 影子价格事件（`ctx.tokenMeter.estimateMessage(original)`），再紧接着写入引用 `sourceEventSeqs: [seq]` 的 `replace` `tool/result`。

<a id="source-map"></a>
### 源码导览

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `ToolResultPruner` 服务（`ctx.toolResultPruner`）、`measureContent`、`pruneContent` 与 `pruneSession` |
| [`src/config.ts`](src/config.ts) | `PRUNE_MARKER`、`DEFAULTS`、`codePointLength` 与 `resolveConfig` 校验逻辑 |
| [`src/types.ts`](src/types.ts) | `ToolResultPruneConfig`、`ResolvedConfig`、`PrunedEntry` 与 `PruneResult` 类型 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/compaction-basic`](../compaction-basic/README.zh.md) — 在压力或溢出压缩时通过 `ctx.get('toolResultPruner')?.pruneSession(...)` 自动触发本裁剪器。
- [`@game-agent/compaction`](../compaction/README.zh.md) — 定义 `compaction/prune` 影子价格协议。
- [`@game-agent/token-meter`](../../llm/token-meter/README.zh.md) — 提供 `ToolResultPruner` 所需的 `estimateMessage` 计量能力。
- [`@game-agent/spill-policy`](../../spill/spill-policy/README.zh.md) — 在工具结果初次进入会话日志前截断并落盘超限输出。

-----

<a id="model-experience"></a>
## 模型体验

<a id="model-experience-tool-result-pruner"></a>
### `ToolResultPruner`

#### 模型看到什么

对于拼接后 `text` 块超过 `thresholdChars` 个码点的 `tool/result` 节点，模型在后续轮次将看到保留的 `headChars` 首部文本、`\n\n[... tool result middle pruned ...]\n\n` 与 `tailChars` 尾部文本，非文本块保持不变。

#### Token 影响

截断冗长工具结果可直接降低输入 token 用量而无需额外调用 LLM 进行摘要；`compaction/prune` 会记录 `shadowedTokenCount` 供 `ctx.tokenMeter` 消费方扣减。

#### KV Cache 影响

每次替换仅在 `pruneSession` 运行时（如遇到压缩压力或溢出恢复）改写 `session.surface` 上既有的 `tool/result` 节点，使下一轮请求从最早被裁剪的工具结果位置起失效 KV Cache 前缀，此后恢复稳定。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts) 与 [`src/config.ts`](src/config.ts) 源码核验的当前边界：

- `ToolResultPruner` 不注册任何自动轮次或步进监听器；自动裁剪仅在消费方（如 `@game-agent/compaction-basic`）调用 `pruneSession` 时发生。
- 预算统计与切片仅按 Unicode 码点计算 `text` 内容块（多码点字素簇仍可能被切开），图像等非文本块既不计入长度也不会被裁剪。
- `pruneSession` 中的每次替换即时写入日志；若同一趟后续 `session.append` 抛错，先前已提交的裁剪替换仍保留在持久化日志中。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
