---
description: "Node PTC 运行时提供方（NodePtcRuntime）：在沙箱化 Node 子进程中执行 TypeScript 程序，支持 per-call、REPL、scoped REPL 与 VM Script 求值器及策略失效清理。"
kind: "package-reference"
---

# @game-agent/ptc-runtime-node

[English](README.md) | 中文

## 概述

`@game-agent/ptc-runtime-node` 通过在受沙箱约束的 Node 子进程中运行 TypeScript 程序并经由有界 `birpc` 换行分隔 JSON 通道通信，实现 `ctx.ptcRuntime`（`NodePtcRuntime`）。它支持 `per-call` 异步函数体、`persistent-in-memory` 普通或作用域 REPL（默认）以及带可选 `scriptPersistence` 的 `vm-script` 求值模式。在同时挂载 `@game-agent/sandbox-policy` 与 `@game-agent/subprocess` 的组合中选用本包。程序仅接受可擦除 TypeScript 语法、在清洗后的环境变量下启动，且会话变更 `sandbox/mode` 时会立即作废保留进程。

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

在向模型暴露 `run_code` 或在 Node.js 环境中调用 `ctx.ptcRuntime` 的 profile 中挂载 `@game-agent/ptc-runtime-node`。

### 何时选用

凡是在挂载了 `fs`、`subprocess`、`sandbox` 与 `sandboxPolicy` 的部署中提供 `ctx.ptcRuntime` 时，选用 `@game-agent/ptc-runtime-node`。profile 配置编辑器可导入 [`@game-agent/ptc-runtime-node/configuration`](src/configuration.ts) 中的 `resolvePersistentExecution()`，打包运行或子进程引导则使用 `@game-agent/ptc-runtime-node/process` 导出的 `runNodeMain`。

### 最小配置

按默认 schema 挂载 `@game-agent/ptc-runtime-node`（默认启用带作用域 REPL 的 `persistent-in-memory`）：

```yaml
- id: ptc-runtime
  name: '@game-agent/ptc-runtime-node'
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `executionMode` | `'per-call' \| 'persistent-in-memory' \| 'vm-script'` | `'persistent-in-memory'` | 求值器与进程生命周期：按次新进程、按归属者保留 REPL 或 VM Script |
| `scriptPersistence` | `boolean` | `false` | 按 `stateOwner` 保留 Script 进程与上下文；仅在 `executionMode: 'vm-script'` 时有效 |
| `replScoped` | `boolean` | `persistent-in-memory` 下为 `true`，否则为 `false` | 将先前顶层绑定复制进后续作用域 REPL 程序；仅在 `'persistent-in-memory'` 下有效 |
| `timeoutMs` | `number` | `120_000` | 默认超时预算（毫秒） |
| `maxTimeoutMs` | `number` | `600_000` | 调用方请求数字 `timeoutMs` 的上限 |
| `maxOutputBytes` | `number` | `67_108_864` | 捕获输出与终态结果/错误合并后的字节上限（`>= 4`） |
| `maxOldGenerationSizeMb` | `number` | `512` | 每个子进程 V8 老生代堆上限（MiB） |
| `maxMessageBytes` | `number` | `134_217_728` | 单条控制帧、在途绑定参数与排队输出的最大字节数 |
| `maxPendingCalls` | `number` | `128` | 单次运行允许的最大并发宿主绑定调用数 |
| `stopGraceMs` | `number` | `3_000` | 强杀进程前等待协作式停止响应的宽限时间 |
| `graceMs` | `number` | `3_000` | 受管进程退出与输出流排空宽限时间 |
| `launch` | `LaunchConfig` | 自动识别 `node-script` 或 `embedded` | 显式覆盖子进程 `executable` 与可选 `bootstrapPath` |

配置校验规则见 [`src/config.ts`](src/config.ts)，`NodePtcRuntime` 服务实现见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明 TypeScript 类型擦除、四类求值器、RPC 帧协议与策略失效清理；配置说明见 [使用本包](#use-this-package)。

### 设计概念

`NodePtcRuntime` 声明注入 `['fs', 'subprocess', 'sandbox', 'sandboxPolicy']` 并通过 `createExecution()` 选定执行模式，使用 Node 内置 `stripTypeScriptTypes` 进行语法擦除（并通过 `src/environment.ts` 抑制实验性特性告警）。每个 `ProgramWorker` 在私有控制信道（基于换行分隔 JSON 的 `birpc`，协议版本 `PROGRAM_PROTOCOL_VERSION = 5`）上拉起执行 `runNodeMain` 的受限子进程，先将 `process.env` 清空至最小启动变量集合（`STARTUP_ENVIRONMENT_NAMES`），再由 `OutputLedger` 按字节预算会计输出。保留型子进程以 `stateOwner` 为键缓存在 `WeakMap` 中，直至 `release(owner)` 或 `PolicyProcesses` 监听到会话 `sandbox/mode` 变更并排空旧进程后才允许下一轮准入。完整输出通知在接收当轮立即计入，避免同轮取消提前关闭输出准入；取消后才收到的通知仍会被丢弃。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `NodePtcRuntime` 服务、环境初始化器注册以及准入/排空生命周期 |
| [`src/config.ts`](src/config.ts) | `NodeConfig` schema、`resolveReplScoped()` 与 `validateConfig()` 边界检查 |
| [`src/configuration.ts`](src/configuration.ts) | `resolvePersistentExecution()` 纯配置辅助函数（`./configuration` 导出） |
| [`src/execution.ts`](src/execution.ts) | `createExecution()`、TypeScript 擦除、各模式 `executionInstructions` 与 `stateOwner` 追踪 |
| [`src/worker.ts`](src/worker.ts) | `ProgramWorker` 宿主侧进程生命周期、绑定派发以及超时/中止强制执行 |
| [`src/process.ts`](src/process.ts) | 子进程 `runNodeMain` RPC 循环（`./process` 导出），配合 `bootstrap.ts` 与 `evaluators/` |
| [`src/policy-processes.ts`](src/policy-processes.ts) | `PolicyProcesses` 追踪器，在会话 `sandbox/mode` 变更后作废保留子进程 |
| [`src/launch.ts`](src/launch.ts) | `resolveLaunch()` 与 `bootstrapArgs()`，支持 `node-script` 与 `embedded` 启动模式 |
| [`src/protocol.ts`](src/protocol.ts) | `PROGRAM_PROTOCOL_VERSION`（`5`）、`HostMethods`、`ProgramMethods` 与 `readProgramResult()` |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/ptc-runtime`](../ptc-runtime/README.zh.md) — `NodePtcRuntime` 实现的抽象 `PtcRuntime` 契约。
- [`@game-agent/tool-executor-ptc`](../../core/tool-executor-ptc/README.zh.md) — 向模型暴露 `NodePtcRuntime.executionInstructions` 并通过 `run_code` 驱动执行。
- [`@game-agent/sandbox-policy`](../../sandbox/sandbox-policy/README.zh.md) — 解析 `SandboxExecutionPolicy` 并提交 `sandbox/mode` 变更。
- [`@game-agent/subprocess`](../../subprocess/subprocess/README.zh.md) — 启动并回收受管子进程及继承控制管道。

-----

<a id="model-experience"></a>
## 模型体验

间接影响，通过 [`@game-agent/tool-executor-ptc`](../../core/tool-executor-ptc/README.zh.md) 向模型透出 `NodePtcRuntime.executionInstructions`，说明语法限制、`inspect(...values)`、模块导入与状态保留规则。

#### KV Cache 影响

只要 `executionMode`、`replScoped` 与 `scriptPersistence` 配置保持不变，`executionInstructions` 在服务构造期即已固定，可在多轮交互间稳定复用 KV Cache。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

`@game-agent/ptc-runtime-node` 当前存在以下已验证限制：

- 仅支持可擦除 TypeScript 语法：Node `stripTypeScriptTypes` 会拒绝 `enum`、`namespace` 与构造函数参数属性。
- 环境初始化器约束：`registerEnvironmentInitializer()` 仅在 `executionMode` 为 `'persistent-in-memory'` 时受支持，最多注册一个，且必须在首次程序准入前与销毁前完成注册。
- 单归属并发与固定策略边界：同一 `stateOwner` 并发调用 `run()` 或在未调用 `release()` 时切换沙箱策略会抛出 `PTC_RUNTIME_CONFLICT`；会话 `sandbox/mode` 变更也会作废并清除保留变量。
- 内存与跨 realm 限制：`maxOldGenerationSizeMb` 仅限制 V8 老生代堆（不含原生内存分配），且 `vm-script` 或绑定返回值可能跨越 V8 realm，导致 `instanceof Array` 或 `instanceof Error` 与宿主构造器不一致。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
