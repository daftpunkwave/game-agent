---
description: "Stdio JSON-RPC 服务端插件（@game-agent/sdk-jsonrpc-server）：处理 initialize、session prompt/query/resume/wait、工作目录 RPC、审批、用户提问与根运行时退出。"
kind: "package-reference"
---

# @game-agent/sdk-jsonrpc-server

[English](README.md) | 中文

## 概述

`@game-agent/sdk-jsonrpc-server` 是一个 Kernel 函数插件（`name = 'sdk-jsonrpc-server'`），通过 stdio 上的换行分隔 JSON-RPC 2.0 协议暴露 **game-agent** 运行时。它处理 `initialize`、`session/prompt`、`session/query`（路由 `/compact`、`/permission`、`/plan` 与 `/goal`）、`session/resume`、`session/wait`、工作目录 RPC、`approval/request`、`user-question/ask` 与 `shutdown`，并推送 `session.event`、`session.status` 及进程内 `subagent.*` 通知。需要在不加载 Web 宿主的 SDK profile 中选用本插件。由于生产默认占用 `process.stdout`，profile 严禁同时加载 stdout 日志插件。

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

在由外部 SDK 客户端通过 stdin/stdout 驱动的 profile 中挂载 `@game-agent/sdk-jsonrpc-server`（切勿加载向 stdout 输出的日志插件）。

### 何时选用

当进程外 TypeScript 或 Python SDK 通过子进程启动 **game-agent** 并经 stdio JSON-RPC 驱动会话时，选用 `@game-agent/sdk-jsonrpc-server`。如需 HTTP/HTTPS 与浏览器 RPC 传输，请改用 [`@game-agent/host-webserver`](../../host/webserver/README.zh.md) 与 [`@game-agent/api-remote-gateway`](../../api/remote-gateway/README.zh.md)。

### 最小配置

在 profile 补丁中挂载本插件（本包仅具名导出 `name`、`inject`、`Config` 与 `apply`，不含默认导出）：

```yaml
- id: sdk-jsonrpc-server
  name: '@game-agent/sdk-jsonrpc-server'
  config:
    maxTokensAsSuccess: false
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `maxTokensAsSuccess` | `boolean` | `false` | 设为 `true` 时，将 `max-tokens` 结束的轮次或 subagent 映射为 `SdkRunStatus` `'ok'` |
| `input` | `Readable` | `process.stdin` | 仅限编程/测试传入的输入流覆盖钩子（不在 YAML schema 中） |
| `output` | `Writable` | `process.stdout` | 仅限编程/测试传入的输出流覆盖钩子（不在 YAML schema 中） |
| `exit` | `(code: number) => void` | `process.exit` | 仅限编程/测试传入的 `shutdown` 退出回调覆盖（不在 YAML schema 中） |
| `processEvents` | `RuntimeProcessEvents` | `process` | 仅限编程/测试传入的进程事件观察源覆盖（不在 YAML schema 中） |

`apply()` 与就绪标记 `sdkSessionActivation` 见 [`src/index.ts`](src/index.ts)，`RigSdkJsonRpcServer` 见 [`src/server.ts`](src/server.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明就绪门控、命令路由、宿主回调与停机时序；配置方式见 [使用本包](#use-this-package)。

### 设计概念

`apply()` 声明注入 `['agents', 'workingDirectory']`，将 `JsonRpcLineTransport` 连接至 `RigSdkJsonRpcServer`，提供 `sdkSessionActivation`，并在收到 `initialize` 时先等待 `ctx.get('loader')?.await()` 确保异步同级插件（如 MCP 工具发现）完成后再返回 `serverInfo`（`game-agent-sdk-runtime`）。若 `initialize` 请求 `provider: 'messages'` 且当前未注册该适配器，服务端会按需挂载 `@game-agent/messages-auth` 与 `@game-agent/llm-messages-api-key`。`query()` 通过 `queryContent()` 校验内容块并以 `queryCommand()` 识别以 `/` 开头的支持命令（`/compact`、`/permission`、`/plan`、`/goal`），挂载 `QueryActivity` 跟踪至完全停稳与目标结束以发送 `session.query.completed`；其余输入回落到 `prompt()`（记录 `sdk-user` 来源与可选 `clientTimeZone`）。收到 `shutdown` 后，插件会排空传输、等待后代与会话句柄释放、销毁根 fiber 并调用 `exit(0)`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 具名插件导出（`name`、`inject`、`Config`、`apply`）、Loader 就绪等待与 `shutdown` 退出 |
| [`src/server.ts`](src/server.ts) | `RigSdkJsonRpcServer` 方法分发、会话生命周期、审批代理与事件推送 |
| [`src/query-input.ts`](src/query-input.ts) | 识别 `/compact`、`/permission`、`/plan` 与 `/goal` 的 `queryCommand()` |
| [`src/query-content.ts`](src/query-content.ts) | `queryContent()` 与 `queryCommandImages()` 内容块校验与图片提取 |
| [`src/query-activity.ts`](src/query-activity.ts) | 追踪输入与目标完成并发送 `session.query.completed` 的 `QueryActivity` |
| [`src/user-questions.ts`](src/user-questions.ts) | 通过 `user-question/ask` 桥接 `user-questions/request` 的 `SdkUserQuestionBridge` |
| [`src/process-events.ts`](src/process-events.ts) | `observeRuntime()` 记录销毁前最后进程事件以辅助断连诊断 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/sdk-protocol`](../protocol/README.zh.md) — 本服务端所承载的 `JsonRpcLineTransport` 帧传输与消息契约。
- [`@game-agent/agent`](../../core/agent/README.zh.md) — 用于创建、恢复并观察 SDK 会话的 `ctx.agents` 注册表。
- [`@game-agent/working-directory`](../../session/working-directory/README.zh.md) — 支撑 `session/working-directory/get` 与 `set` 的 `ctx.workingDirectory`。
- [`@game-agent/user-questions`](../../interaction/user-questions/README.zh.md) — `SdkUserQuestionBridge` 所桥接的 `user-questions/request` 瀑布式事件（waterfall）。

-----

<a id="model-experience"></a>
## 模型体验

间接影响，通过接收用户提示词与内联图片（标记为 `sdk-user` / `user` 来源及可选 `clientTimeZone`）、转发 `approval/request` 与 `user-question/ask` 人工决策以及向宿主客户端回传 `session.event` / `session.query.completed` 实现交互。

#### KV Cache 影响

无直接影响；提示词段落、工具 schema 与 KV Cache 稳定性取决于初始化选定的模型路由及挂载的 agent 插件，且 `initialize()` 在配置完成后不支持重复初始化。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

`@game-agent/sdk-jsonrpc-server` 当前具备以下已验证限制：

- 独占 `stdout` 通道：生产默认将 `process.stdout` 直接绑定至 `JsonRpcLineTransport`，挂载本插件的 profile 严禁加载任何 stdout 日志插件。
- 单次初始化与仅限 `messages` 回退：`initialize()` 为全部 SDK 会话配置单一 `provider`、`model`、`cwd` 与可选 `maxTokens` 且不支持重复初始化；当未预先注册适配器时仅支持惰性挂载 `messages` 适配器。
- 仅支持恢复根会话与本地 subagent 通知：`session/resume` 拒绝直接恢复 subagent 会话（必须恢复其根会话）并拒绝在已被定时提醒恢复的会话上覆盖 `permissionMode`，且 `subagent.finished` 仅针对进程内（`info.local`）subagent 发送。
- 假定宿主层直接组合工具插件：`createSession()` 假定模型可见插件挂载于宿主平面，不会自动加入 `@game-agent/agent-preset-registry` 预设。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
