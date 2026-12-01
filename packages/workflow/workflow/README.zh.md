---
description: "工作流引擎接口（ctx.workflowEngine）：抽象的 WorkflowEngine 服务、运行与结果类型、WorkflowError 错误码，以及只读的 workflow/* 生命周期事件。"
kind: "package-reference"
---

# `@game-agent/workflow`

[English](README.md) | 中文

## 概述

`@game-agent/workflow` 定义所有工作流引擎都要实现的接口。它声明注册为 `ctx.workflowEngine` 的抽象服务 `WorkflowEngine`，其 `start()` 接收脚本、元数据块、可选参数和父 agent，返回一个 `result` 永不 reject 的运行对象。它还定义带机器可路由错误码的 `WorkflowError`，以及六个只读的 `workflow/*` 事件。编写引擎或观察运行时使用本包；它本身不执行任何东西。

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

从 `@game-agent/workflow`（或没有运行时导入的 `@game-agent/workflow/types`）导入类型，并挂载一个具体引擎，例如 [`@game-agent/workflow-ptc`](../workflow-ptc/README.zh.md)。

### 适用场景

实现工作流引擎、从其他插件启动运行，或监听 `workflow/*` 事件时依赖本包。面向模型的工具在 [`@game-agent/tool-workflow`](../tool-workflow/README.zh.md) 中；本包不增加任何模型可见的内容。

### 最小配置

本包没有自己的插件行。引擎通过继承抽象服务来实现：

```ts
import WorkflowEngine, { type WorkflowRun, type WorkflowStartRequest } from '@game-agent/workflow'

class MyEngine extends WorkflowEngine {
  start(request: WorkflowStartRequest): WorkflowRun {
    throw new Error('not implemented')
  }
}
```

`WorkflowStartRequest` 包含 `script`、`meta`（`name`、`description`，可选 `whenToUse` 与 `phases`）、可选的 `args`、`subagentProvider`、`maxTotalAgents`、父 agent `parent`，以及可选的 `signal`。[`src/runtime-types.ts`](src/runtime-types.ts) 与 [`src/types.ts`](src/types.ts) 是权威定义。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明引擎必须遵守的约定；类型见[使用本包](#use-this-package)。

### 设计概念

请求无法启动时（例如 `META_INVALID` 或 `SCRIPT_PARSE`），引擎同步抛出 `WorkflowError`。一旦返回了 `WorkflowRun`，所有失败都通过 `result.stopReason`（`completed`、`cancelled` 或 `error`）和可选的 `errorCode` 给出，`dispose()` 会等待脚本及其子 agent 结束。所有 `WorkflowErrorCode` 都是致命错误，因此 `parallel()` 与 `pipeline()` 会把它重新抛出，而不是把单个元素变成 `null`。`emitWorkflowEvent()` 分发 `workflow/start`、`workflow/phase`、`workflow/log`、`workflow/agent-start`、`workflow/agent-end` 与 `workflow/end`，监听器出错时只记录日志，不影响运行。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `WorkflowEngine`、`WorkflowError`、`isFatalWorkflowError` 与 `workflow/*` 事件声明 |
| [`src/runtime-types.ts`](src/runtime-types.ts) | `WorkflowStartRequest` 与 `WorkflowRun` |
| [`src/types.ts`](src/types.ts) | 没有运行时导入的运行标识、元数据、结果与事件负载类型 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/workflow/`](../README.zh.md) — 引擎接口、引擎实现与工具的分组概览。
- [`@game-agent/workflow-ptc`](../workflow-ptc/README.zh.md) — 本仓库中的引擎实现。
- [`@game-agent/tool-workflow`](../tool-workflow/README.zh.md) — 启动运行的面向模型工具。

-----

<a id="model-experience"></a>
## 模型体验

无，因为本包只声明引擎接口与事件；模型通过 [`@game-agent/tool-workflow`](../tool-workflow/README.zh.md) 接触工作流。

#### KV Cache 影响

本包不增加提示词文本和工具，缓存的请求前缀不受影响。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下为对照 [`src/index.ts`](src/index.ts) 与 [`src/types.ts`](src/types.ts) 核实的当前约定：

- `workflow/end` 事件携带停止原因、错误与 agent 计数，但不带结果值；需要结果值的使用方读取 `run.result`。
- 事件只读：监听器不能暂停、引导或取消运行。
- 工作流是每次请求传入的脚本；本包不提供保存工作流的存储。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
