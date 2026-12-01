---
description: "程序化工具调用执行器插件（@game-agent/tool-executor-ptc）：暴露 run_code 工具、生成 TypeScript SDK 声明，并通过 ToolsService 调度嵌套调用。"
kind: "package-reference"
---

# @game-agent/tool-executor-ptc

[English](README.md) | 中文

## 概述

`@game-agent/tool-executor-ptc` 是一个 Kernel 插件（`name = 'ptc-tool-executor'`），借助 `ctx.ptcRuntime` 将 `PtcExecutor` 挂载到 `ctx.tools.setExecutor()`。它不再将每个已注册工具作为独立原生 schema 暴露，而是仅暴露单一的 `run_code` 传输工具，注入 `tools:ptc-only` 与 `tools:sdk` TypeScript SDK 提示词段落（`renderToolsSdk()`），并在受超时比例配额与并发上限约束的条件下，通过 `ToolExecutionPipeline` 调度程序内的嵌套工具调用。当需要模型在单轮内通过编写 TypeScript 程序批处理或组合多次工具调用时，选用本包。直接调用 `run_code` 之外的工具会被拒绝。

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

在目标作用域中随 `@game-agent/tools`、`@game-agent/system-prompt` 及 `@game-agent/ptc-runtime` 提供方（`ctx.ptcRuntime`）一同挂载 `@game-agent/tool-executor-ptc`。

### 适用场景

当模型适合在单次请求中编写简短 TypeScript 程序以循环、过滤或串联多次工具调用时，选用 `@game-agent/tool-executor-ptc`。若偏好直接原生函数调用或未挂载 `ptcRuntime`，请改用 [`@game-agent/tool-executor-native`](../tool-executor-native/README.zh.md)。

### 最小配置

在 Kernel YAML 中挂载 `@game-agent/tool-executor-ptc`，可配置每分钟子调用配额与最大并发数：

```yaml
- id: tool-executor-ptc
  name: '@game-agent/tool-executor-ptc'
  config:
    maxSubCallsPerMinute: 1024
    maxParallelSubCalls: 10
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `maxSubCallsPerMinute` | `number` | `1024` | 按运行时超时分钟数折算的嵌套工具调用尝试配额（最小为 `1`） |
| `maxParallelSubCalls` | `number` | `10` | 单个程序内并发安全子调用的最大同时在途数（设为 `1` 时串行执行） |

`PtcExecutor`、`createRunCodeTool()`、`renderToolsSdk()` 与 `tools/ptc-dispatch-log` 见 [`src/index.ts`](src/index.ts) 与 [`src/config.ts`](src/config.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明 `PtcExecutor` 如何生成 SDK 提示词、施加子调用配额与记录嵌套派发；配置方式见[使用本包](#use-this-package)。

### 设计概念

`PtcExecutor`（`inject = ['tools', 'systemPrompt', 'ptcRuntime']`）注册两个系统提示词段落：位于 `PTC_ONLY` 的 `tools:ptc-only` 与位于 `TOOLS_SDK` 的 `tools:sdk`（均设置 `interpolate: false`）。`renderToolsSdk()` 通过 `jsonSchemaToTs()` 将工具 JSON Schema 转换为符合 `runtime.programFormat` 的 TypeScript 接口与可调用声明。`describe()` 仅输出单个 `run_code`（`RUN_CODE_NAME`）工具定义，而 `pipeline` 会拒绝模型顶层直接调用任何其他工具。在 `createRunCodeTransport()` 内，`PtcCalls` 负责取消同步、经受守卫的 `ToolExecutionPipeline` 调度嵌套工具、按超时计算调用预算（超限抛出 `ToolCallLimitExceededError`）、替换附件图像引用（`substituteProgramImages()`），并通过 `tools/ptc-dispatch-log` 瀑布流过滤写入持久化 `tool/ptc-dispatch` 事件。当 `runtime.retainsState` 为 `true` 时，`reset(agent)` 会清空保留状态并向会话注入重置通知。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `PtcExecutor`、`name = 'ptc-tool-executor'`、`inject`、`apply()` 与 `reset()` |
| [`src/config.ts`](src/config.ts) | `Config` schema（`maxSubCallsPerMinute`、`maxParallelSubCalls`） |
| [`src/ptc.ts`](src/ptc.ts) | `createRunCodeTransport()`、`requirePtcRuntime()` 与嵌套调用桥接 |
| [`src/run-code.ts`](src/run-code.ts) | 支持显式运行时的自定义程序工具 `createRunCodeTool()` |
| [`src/ts-types.ts`](src/ts-types.ts) | `jsonSchemaToTs()` 与 `renderToolsSdk()` TypeScript SDK 代码生成器 |
| [`src/ptc-calls.ts`](src/ptc-calls.ts) | 追踪活跃执行、嵌套调用与重置边界的 `PtcCalls` |
| [`src/program-images.ts`](src/program-images.ts) | 处理结果中附件图片引用的 `substituteProgramImages()` |
| [`src/errors.ts`](src/errors.ts) | `ToolCallLimitExceededError`、`CodeRunFailedError` 与 `CodeResetFailedError` |
| [`src/runtime-types.ts`](src/runtime-types.ts) | `tools/ptc-dispatch-log` 瀑布流事件声明 |
| [`src/types.ts`](src/types.ts) | `PtcDispatchStartEventData` 与 `PtcDispatchEventData` |
| [`src/client.ts`](src/client.ts) | 浏览器端安全重导出 `./types.ts` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/core/`](../README.zh.md) — 运行时与循环包分组总览。
- [`@game-agent/tools`](../tools/README.zh.md) — `ToolsService`、`ToolExecutionPipeline` 与 `RUN_CODE_NAME` 保留名约定。
- [`@game-agent/tool-executor-native`](../tool-executor-native/README.zh.md) — 原生直接函数调用执行器替代方案。
- [`@game-agent/ptc-runtime`](../../ptc-runtime/ptc-runtime/README.zh.md) — 底层 `ctx.ptcRuntime` 沙箱求值接口。

-----

<a id="model-experience"></a>
## 模型体验

### `run_code`、`tools:ptc-only` 与 `tools:sdk`

#### 模型看到什么

模型仅看到单个 `run_code` 工具 schema、禁止直接调用其他工具的 `tools:ptc-only` 指令，以及 `renderToolsSdk()` 生成的 `tools:sdk` TypeScript 声明；调用后收到程序筛选整理的返回值或结构化错误（`CodeRunFailedError`）。

#### Token 影响

用单一 `run_code` schema 加紧凑的 `tools:sdk` TypeScript 签名替代大量独立工具 JSON Schema，并允许程序在返回前先过滤或聚合中间工具输出，显著减少多步中间结果占用的 token。

#### KV Cache 影响

`tools:ptc-only` 与 `tools:sdk` 均以 `interpolate: false` 留在 `systemPrompt` 中；只要可见工具注册保持不变，SDK 声明与 `run_code` schema 即可跨轮稳定命中 KV Cache。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了 PTC 运行时依赖与调度隔离边界：

- **强依赖 `ctx.ptcRuntime`**：`PtcExecutor` 声明注入 `ptcRuntime`，若作用域内缺少支持的 PTC 运行时提供方（如 `@game-agent/ptc-runtime-node`）则会启动失败或抛错。
- **拒绝直接调用非 `run_code` 工具**：模型直接发起的任何其他已注册工具调用均会以 `ToolNotFoundError` 拒绝，并提示改为在 `run_code` 内调用。
- **`reset()` 仅支持有状态运行时**：当 `runtime.retainsState` 为 `false` 时，调用 `PtcExecutor.reset()` 会抛出 `CodeResetFailedError`。
- **单作用域仅限一个执行器**：若同作用域已注册其他 `ToolExecutor`，挂载 `@game-agent/tool-executor-ptc` 会抛错失败。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
