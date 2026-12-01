---
description: "工作流引擎（ctx.workflowEngine）：在沙箱化的 Node.js 程序化工具调用运行时中执行编排脚本，并把每次 agent() 调用经 ctx.subagents 启动为子 agent。"
kind: "package-reference"
---

# `@game-agent/workflow-ptc`

[English](README.md) | 中文

## 概述

`@game-agent/workflow-ptc` 把工作流引擎注册为 `ctx.workflowEngine`。它先在宿主上校验每个脚本的元数据块和语法，再在程序化工具调用运行时的独立 Node.js 进程中、按调用方会话的沙箱文件策略运行脚本。脚本内只有 `agent()`、`parallel()`、`pipeline()`、`phase()`、`log()` 与 `args` 这几个辅助项；每次 `agent()` 调用都经 `ctx.subagents` 成为一个子 agent。只要挂载了 `@game-agent/tool-workflow` 就选用本包；并发数、每次运行的子 agent 数和每次调用的元素数都有上限。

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

在 `ctx.subagents`、Node.js 版 `ctx.ptcRuntime`、`ctx.sandboxPolicy` 与 `ctx.workingDirectory` 之后挂载本引擎。

### 适用场景

作为 [`@game-agent/tool-workflow`](../tool-workflow/README.zh.md) 背后的引擎时选用 `@game-agent/workflow-ptc`。它需要 [`@game-agent/ptc-runtime-node`](../../ptc-runtime/ptc-runtime-node/README.zh.md) 提供的 Node.js 运行时，遇到其他语言的运行时会拒绝加载。

### 最小配置

```yaml
- id: workflow-ptc
  name: '@game-agent/workflow-ptc'
  config:
    provider: spawn
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `provider` | `string` | `spawn` | 子 agent 所用的 `ctx.subagents` 提供方，单次请求可覆盖 |
| `maxConcurrentAgents` | `number` | `0` | 并发的 `agent()` 调用数；`0` 解析为 `min(16, max(1, CPU 核数 - 2))` |
| `maxTotalAgents` | `number` | `1000` | 单次运行可启动的 `agent()` 调用数，单次请求可调低 |
| `maxItemsPerCall` | `number` | `4096` | 单次 `parallel()` 或 `pipeline()` 调用接受的元素数 |
| `syncTimeoutMs` | `number` | `5000` | 脚本第一段同步执行的时限 |

[`src/index.ts`](src/index.ts) 定义了 `Config` schema 与引擎。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明脚本如何运行；配置见[使用本包](#use-this-package)。

### 设计概念

`start()` 校验元数据块，在宿主上解析脚本体（仍含 `export const meta` 的脚本体会被拒绝），确定子 agent 提供方和单次运行的子 agent 上限，然后返回 `PtcWorkflowRun`。运行对象解析父 agent 的工作目录和父会话的沙箱策略；运行时无法执行 `danger-full-access` 以外的策略时直接失败。guest 程序在运行时进程中执行，为脚本辅助项创建一个新的 VM 上下文，每次 `agent()` 调用和每批进度都回调宿主，因此子 agent 以带有自身工具的普通 agent 身份运行。子 agent 的普通失败解析为 `null`；致命的 `WorkflowError` 会结束运行。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `PtcWorkflowEngine`、`Config`、请求校验与 `workflow/*` 事件 |
| [`src/host.ts`](src/host.ts) | `PtcWorkflowRun`：运行时调用、子 agent 归属、取消与进度 |
| [`src/runtime.ts`](src/runtime.ts) | `WorkflowExecution`：脚本辅助项、并发上限与结果序列化 |
| [`src/guest.ts`](src/guest.ts) | 在运行时进程中执行单个工作流的 guest 入口 |
| [`src/guest-source.ts`](src/guest-source.ts) | 发送给运行时的生成式 guest 程序文本 |
| [`src/meta.ts`](src/meta.ts) | 元数据块校验 `validateMeta()` |
| [`src/realm.ts`](src/realm.ts) | 跨 VM 边界取值的 `materializeFromRealm()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/workflow/`](../README.zh.md) — 引擎接口、引擎实现与工具的分组概览。
- [`@game-agent/workflow`](../workflow/README.zh.md) — 本引擎实现的接口与错误码。
- [`@game-agent/ptc-runtime-node`](../../ptc-runtime/ptc-runtime-node/README.zh.md) — 执行脚本的 Node.js 运行时。
- [`@game-agent/subagent`](../../subagent/subagent/README.zh.md) — `agent()` 背后的子 agent 提供方。

-----

<a id="model-experience"></a>
## 模型体验

间接影响：通过 [`@game-agent/tool-workflow`](../tool-workflow/README.zh.md)，其工具结果携带脚本的返回值；每个由 `agent()` 启动的子 agent 都是拥有独立上下文的单独 agent。

#### KV Cache 影响

引擎不向调用方 agent 增加提示词文本或工具，调用方的缓存前缀不受影响；每个子 agent 自建请求前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下为对照 [`src/index.ts`](src/index.ts)、[`src/host.ts`](src/host.ts) 与 [`src/runtime.ts`](src/runtime.ts) 核实的当前行为：

- 脚本没有文件系统、网络、定时器或 Node.js API；所有工作都在子 agent 中完成。
- `agent()` 只接受 `label`、`phase`、`schema`、`provider` 与 `model`；`effort`、`isolation` 与 `agentType` 会被作为不支持的选项拒绝。
- `opts.schema` 必须是根为 object、且在共享工具 schema 校验器所接受子集内的 JSON Schema，否则以 `UNSUPPORTED_SCHEMA` 结束运行。
- 只有脚本的第一段同步执行有时限；整个运行没有时限，只能通过取消结束。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
