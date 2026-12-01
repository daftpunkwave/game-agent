---
description: "原生工具执行器插件（@game-agent/tool-executor-native）：直接投影原生 ToolSchema 定义并通过 ToolExecutionPipeline 批量执行工具。"
kind: "package-reference"
---

# @game-agent/tool-executor-native

[English](README.md) | 中文

## 概述

`@game-agent/tool-executor-native` 是一个 Kernel 插件（`name = 'native-tool-executor'`），通过 `ctx.tools.setExecutor()` 挂载 `NativeToolExecutor`。它将当前可见的每个 `ToolDefinition` 直接投影为模型侧原生 JSON 函数 schema（`projectToolSchema`），并借助 `@game-agent/tools/pipeline` 的 `executeToolBatch` 与 `ToolExecutionPipeline` 执行每步工具批次。当模型应直接通过原生函数调用触发已注册工具（而非经由 `run_code` 程序脚本）时，选用本包。每个作用域同时只能激活一个执行器；如需 PTC（程序化工具调用）模式，请改挂 `@game-agent/tool-executor-ptc`。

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

在根部署或 agent/预设作用域中随 `@game-agent/tools` 一同挂载 `@game-agent/tool-executor-native`，即可启用原生直接工具执行。

### 适用场景

当 LLM 需要以原生函数调用形式一对一触发工具时，选用 `@game-agent/tool-executor-native`。若希望模型在单个 `run_code` 沙箱 TypeScript 程序内通过代码编排调用工具，请在该作用域改挂 [`@game-agent/tool-executor-ptc`](../tool-executor-ptc/README.zh.md)。

### 最小配置

在 Kernel YAML 中挂载 `@game-agent/tool-executor-native`（无 `Config` 配置项）：

```yaml
- id: tool-executor-native
  name: '@game-agent/tool-executor-native'
```

`NativeToolExecutor`、`name`、`inject` 与 `apply()` 见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明 `NativeToolExecutor` 如何衔接 `ToolsService` 与 `ToolExecutionPipeline`；用法见[使用本包](#use-this-package)。

### 设计概念

`apply(ctx)` 在挂载 fiber 内调用 `ctx.tools.setExecutor(new NativeToolExecutor(ctx))`，为该作用域注册执行器并在 fiber 销毁时自动解除。`describe(tools)` 直接对每个解析后的 `ToolDefinition` 调用 `projectToolSchema(definition, false)`，不额外注入提示词段落。`execute(input)` 直接委托给 `executeToolBatch(input, this.pipeline, this.maxParallel)`，其中 `this.pipeline` 为 `ToolExecutionPipeline(ctx)`，`maxParallel` 默认返回 `10`（实际步级并发上限亦受 `AgentLoop` 的 `maxParallelToolCalls` 约束）。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `NativeToolExecutor`、`name = 'native-tool-executor'`、`inject = ['tools']` 与 `apply()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/core/`](../README.zh.md) — 运行时与循环包分组总览。
- [`@game-agent/tools`](../tools/README.zh.md) — `ToolsService`、`ToolExecutionPipeline` 与 `executeToolBatch`。
- [`@game-agent/tool-executor-ptc`](../tool-executor-ptc/README.zh.md) — 基于 `run_code` 的程序化工具执行器替代方案。
- [`@game-agent/agent-loop`](../agent-loop/README.zh.md) — 调用 `ctx.tools.execute()` 时提供 `maxParallelToolCalls` 限制。

-----

<a id="model-experience"></a>
## 模型体验

### `NativeToolExecutor.describe()`

#### 模型看到什么

模型会直接看到当前 agent 作用域内所有可见且已激活的 `ToolDefinition` 对应的原生 JSON 函数 schema（`ToolSchema`），不含 `run_code` 包装及额外 SDK 提示词段落。

#### Token 影响

提示词 token 开销随作用域内可见工具的数量与参数 schema 复杂度线性增长。

#### KV Cache 影响

只要当前作用域的已解析工具集与 `@game-agent/system-prompt` 排序保持稳定，工具定义前缀即可在多轮间持续复用 KV Cache。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了单作用域单执行器的约定：

- **同一作用域仅允许一个活跃执行器**：在已设置执行器的作用域内再次调用 `ctx.tools.setExecutor()` 会抛错；除非拆分子作用域隔离，否则不能在同一作用域同时挂载原生与 PTC 执行器。
- **插件 `apply()` 默认将 `maxParallel` 设为 `10`**：直接实例化类可传入自定义 `maxParallel` 回调，而 `apply(ctx)` 固定使用 `() => 10`（实际批并发度仍受 `ToolBatchInput` 与 `AgentLoop` 限制）。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
