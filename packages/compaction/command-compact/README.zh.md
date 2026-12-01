---
description: "面向人工交互的 /compact 斜杠命令插件，基于 ctx.commands 与 ctx.compaction 注册无参数的手动压缩命令。"
kind: "package-reference"
---

# `@game-agent/command-compact`

[English](README.md) | 中文

## 概述

`@game-agent/command-compact` 在 `ctx.commands` 上注册面向人工交互的 `/compact` 命令（`definitionId: '@game-agent/command-compact'`），将无参数的手动压缩请求委托给 `ctx.compaction.compactNow`。它将预期的 `ManualCompactionError` 错误码（`busy`、`cancelled`、`changed`、`summary`、`commit`、`persistence`）映射为可读的 `CommandResult` 错误结果，并追踪进行中的命令 Promise 以在插件销毁时等待正在执行的压缩完全停稳（quiescence）。本包注入 `commands` 与 `compaction`，不接受配置或命令行参数。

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

在同时挂载了 `@game-agent/commands` 与 `ctx.compaction` 提供方的 profile 中启用 `command-compact`，以便用户或客户端通过 `/compact` 按需压缩空闲会话。

<a id="when-to-choose-it"></a>
### 何时选用

当用户界面（CLI、Web 或 RPC）需要提供与具体压缩后端解耦的显式 `/compact` 命令时选用本包。若调用方需从代码中以编程方式触发压缩而无需斜杠命令，应直接调用 `ctx.compaction.compactNow`。

<a id="minimal-configuration"></a>
### 最小配置

在 `game-agent.patch.yml` 中挂载；[`src/index.ts`](src/index.ts) 声明 `inject = ['commands', 'compaction']`，无 `Config` 配置项：

```yaml
- id: command-compact
  name: '@game-agent/command-compact'
```

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何实现上述行为；可观测的外部约定见[使用本包](#use-this-package)。

<a id="design-concept"></a>
### 设计思路

在 `src/index.ts` 中，`apply(ctx)` 维护活跃调用集合 `Set<Promise<CommandResult>>`，并在 `ctx.effect` 中先 yield 等待 `Promise.allSettled(active)` 再注册 `'compact'` 命令（后进先出释放顺序先注销命令入口再等待在途任务停稳）。`executeCompact` 对非空 `invocation.rawInput` 返回 `Usage: /compact (no arguments)`，调用 `ctx.compaction.compactNow(invocation.agent, invocation.signal, invocation.commandId)`，分别报告 `No compactable history yet.` 或 `Compacted N history items (~M tokens).`（附带 `sourceEventSeq: result.summarySeq`），并将 `ManualCompactionError` 错误码转换为面向用户的 `CommandResult` 错误结果。

<a id="source-map"></a>
### 源码导览

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 函数式插件（`name`、`inject`、`apply`）、`/compact` 处理器与 `ManualCompactionError` 映射 |
| [`locale/en.json`](locale/en.json) | 英文命令元数据（`meta.title`） |
| [`locale/zh.json`](locale/zh.json) | 简体中文命令元数据（`meta.title`） |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/compaction`](../compaction/README.zh.md) — 定义 `compactNow`、`ManualCompactionError` 与 `ManualCompactAgentContext`。
- [`@game-agent/compaction-basic`](../compaction-basic/README.zh.md) — 处理 `/compact` 请求的默认 `ctx.compaction` 提供方。
- [`@game-agent/commands`](../../interaction/commands/README.zh.md) — 托管命令的 `ctx.commands` 注册表与 `CommandResult` 生命周期。

-----

<a id="model-experience"></a>
## 模型体验

间接通过 `ctx.compaction.compactNow` 产生影响：当底层压缩后端成功时，旧轮次会被替换为检查点；`/compact` 命令本身只返回面向人工的 `CommandResult`，不向模型添加工具或提示词文本。

#### KV Cache 影响

本包不直接构造模型请求；手动执行 `/compact` 带来的 KV Cache 变化完全取决于所挂载的 `ctx.compaction` 提供方实现。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts) 源码核验的当前边界：

- `/compact` 拒绝携带任何参数（`Usage: /compact (no arguments)`），不支持指定自定义保留预算、范围或摘要提示。
- 当目标 agent（智能体）正忙、存在待处理的唤醒输入或已有未闭合压缩锁时，执行 `/compact` 会返回 `busy` 错误，无法打断正在进行的轮次。
- 除 `ManualCompactionError` 与 `invocation.signal` 中止之外的异常会直接向上抛出，而不会转换为 `CommandResult` 错误文本。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
