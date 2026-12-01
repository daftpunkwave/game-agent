---
description: "工具注册表与执行流水线插件（@game-agent/tools）：提供 defineTool schema DSL、作用域 allow/deny 限制、单调守卫与原生/PTC 批调度。"
kind: "package-reference"
---

# @game-agent/tools

[English](README.md) | 中文

## 概述

`@game-agent/tools` 提供 `ctx.tools`（`ToolsService`），作为模型可调用工具的统一注册表、参数与输出校验 DSL（`defineTool`）、限制/守卫层及执行流水线。插件使用强类型 `ParameterSchemaSpec` 与 `output.schema` 注册工具，各 agent 作用域可叠加 `restrict()`（`allow`/`deny`）掩码、`guard()` 校验与步进级 `when` 激活条件。编写或调用任何 agent 工具时均应依赖本包；具体执行器（`NativeToolExecutor` 或 `PtcExecutor`）通过 `ctx.tools.setExecutor()` 独立挂载。注册或限制保留名称 `run_code` 始终失败。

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

将 `@game-agent/tools` 与 `@game-agent/system-prompt` 及执行器插件（`@game-agent/tool-executor-native` 或 `@game-agent/tool-executor-ptc`）一同挂载，即可启用模型工具调用。

### 适用场景

所有工具插件（`defineTool`）、策略钩子（`tools/pre-execute`、`tools/execute`、`tools/post-execute`、`tools/result`）或作用域 `restrict()`/`guard()` 过滤器均应将其列为对等依赖。`@game-agent/tools` 自身的旧版 `mode` 与 `maxParallelSubCalls` 配置键已被 `z.never()` 禁用，请通过挂载对应执行器插件选择执行模式。

### 最小配置

在 Kernel YAML 中挂载 `@game-agent/tools`（无需配置字段）：

```yaml
- id: tools
  name: '@game-agent/tools'
```

`ToolsService`、`defineTool()`、`ToolDefinition` 与 `ToolExecutionPipeline` 见 [`src/index.ts`](src/index.ts)、[`src/schema.ts`](src/schema.ts) 与 [`src/contracts.ts`](src/contracts.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明作用域可见性、schema 校验与执行流水线机制；用法见[使用本包](#use-this-package)。

### 设计概念

`ToolsService`（`inject = ['systemPrompt']`）通过 `ScopedLayers` 管理工具定义、`allow`/`deny` 限制（对继承的全局与祖先工具取交集，同时保留本作用域自身注册的工具）以及单调递增的 `ToolGuard` 断言。`defineTool()` 将 `ParameterSchemaSpec` 编译为 `ParameterJsonSchema`，并对 `output.schema` 强制执行 `assertSupportedJsonSchema()`。每次模型步进前，`resolve()` 计算 `when` 条件冻结出本步的 `ResolvedToolSet`。调用 `execute()` 时，当前 `ToolExecutor` 将调用送入 `ToolExecutionPipeline`（`./pipeline`）依次经过：守卫检查、`validateArgs()` 参数校验、作用域过滤的 `tools/pre-execute`（审批/拒绝/取消）、`tools/execute`（超时/重试包裹）、`definition.execute()`、输出 schema 校验、`tools/post-execute` 与只读 `tools/result` 通知。`executeToolBatch()` 使用独占屏障串行执行非并发安全调用，并用有界滚动池并发执行并发安全调用。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `ToolsService`（`ctx.tools`）、`register()`、`restrict()`、`resolve()`、`guard()` 与 `setExecutor()` |
| [`src/contracts.ts`](src/contracts.ts) | `ToolDefinition`、`ToolExecution`、`ToolRunContext`、`ToolGuard` 与 `RUN_CODE_NAME` |
| [`src/schema.ts`](src/schema.ts) | `defineTool()`、`ParameterSchemaSpec` DSL、`validateArgs()` 与 `projectToolSchema()` |
| [`src/json-schema.ts`](src/json-schema.ts) | 受限 JSON Schema 子集（`assertSupportedJsonSchema()`、`validateJsonSchemaValue()`） |
| [`src/pipeline.ts`](src/pipeline.ts) | `ToolExecutionPipeline`、取消信号融合、守卫/钩子阶段与 `executeToolBatch` |
| [`src/batch.ts`](src/batch.ts) | 滚动并发池与独占屏障批调度器 |
| [`src/executor.ts`](src/executor.ts) | `ToolExecutor`、`ToolBatchInput`、`ToolBatchResult` 与 `ToolExecutorUnavailableError` |
| [`src/events.ts`](src/events.ts) | 作用域 `tools/pre-execute`、`tools/execute`、`tools/post-execute`、`tools/result` 与 `tools/change` |
| [`src/presentation.ts`](src/presentation.ts) | 与客户端无关的 `ToolCallView` 与 `ToolResultView` 渲染意图类型 |
| [`src/error-codes.ts`](src/error-codes.ts) | 持久化审批与上下文错误常量（`APPROVAL_REJECTED` 等） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/core/`](../README.zh.md) — 运行时与循环包分组总览。
- [新增工具指南](../../../docs/cookbook/adding-a-tool.zh.md) — 使用 `defineTool()` 编写工具的实操手册（cookbook）。
- [`@game-agent/tool-executor-native`](../tool-executor-native/README.zh.md) — 原生直接批执行 `ToolExecutor` 插件。
- [`@game-agent/tool-executor-ptc`](../tool-executor-ptc/README.zh.md) — 基于 `run_code` 的程序化 `ToolExecutor` 插件。
- [`@game-agent/system-prompt`](../system-prompt/README.zh.md) — 接收 `ToolsService` 投影的工具 schema 列表。

-----

<a id="model-experience"></a>
## 模型体验

### `ToolsService` schema 投影与流水线结果

#### 模型看到什么

模型看到当前生效的 `ToolExecutor.describe()` 所生成的 `ToolSchema[]`（经 `projectToolSchema()` 转换的原生函数 schema 或 PTC `run_code` 工具加 SDK 类型），该列表已由 `resolve()` 与 `restrict()` 按步过滤；执行后模型收到 `definition.output.render()` 生成的无损 JSON `ContentBlock[]` 或结构化错误诊断。

#### Token 影响

仅当工具在当前作用域可见且 `when` 激活断言通过时才会投影到该步的 `ToolSchema[]` 中，避免已禁用或受限能力占用 schema token。

#### KV Cache 影响

只要已注册工具、`restrict()` 掩码与 `when` 条件在会话期间保持稳定，`systemPrompt` 的 `toolOrder` 或码元排序就能维持工具 schema 前缀在 KV Cache 中的复用；动态 `when` 切换工具可见性时会改变 schema 前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了严格的 schema、执行器与作用域不变量：

- **必须挂载显式 `ToolExecutor` 插件**：若当前或祖先作用域未激活 `@game-agent/tool-executor-native` 或 `@game-agent/tool-executor-ptc`（或调用 `setExecutor()`），`ctx.tools.execute()` 与提示词组装会抛出 `ToolExecutorUnavailableError`。
- **禁止注册或限制 `run_code`**：`register()` 与 `restrict()` 均拒绝 `run_code`（`RUN_CODE_NAME`），以确保 PTC 模式入口不与普通能力工具冲突。
- **`restrict()` 必须作用于子作用域且仅限已知全局工具**：在根上下文调用 `tools.restrict()`、传入空 `allow`/`deny` 或引用未知全局工具名会立即抛错。
- **拒绝旧版 `mode` 与 `maxParallelSubCalls` 配置键**：执行器拆分后，`ToolsService.Config` 已将这两个字段设为 `z.never()`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
