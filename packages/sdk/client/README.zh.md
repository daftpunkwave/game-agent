---
description: "TypeScript SDK 客户端：把同版本的 game-agent --profile sdk 运行时作为子进程启动，并通过 GameAgent 与 RigClient 以 stdio JSON-RPC 驱动会话。"
kind: "package-library"
---

# @game-agent/sdk-client

[English](README.md) | 中文

## 概述

`@game-agent/sdk-client` 让 Node 程序以子进程方式嵌入 game-agent。`GameAgent` 从已安装的 `@game-agent/cli` 启动 `game-agent --profile sdk`，执行提示并返回最终回复与会话事件；`RigClient` 是更底层的 JSON-RPC 客户端。它总是新启动一个运行时，无法接入已在运行的运行时。调用方负责子进程的环境变量，并且必须调用 `close()`。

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

### 何时使用

在 game-agent 之外、需要运行 agent 轮次并读取结果的程序中使用，例如测试运行器、批处理任务或其他服务。在 game-agent 组合内部，请直接使用会话与 agent 服务。

### 入口

```ts
import { GameAgent } from '@game-agent/sdk-client'

await using agent = new GameAgent({ model: 'my-model' })   // spawns `game-agent --profile sdk`
const result = await agent.run('Summarize the open issues')
console.log(result.finalResponse, result.finishReason)     // e.g. '…', 'completed'
```

`run` 返回 `RunResult`，包含 `sessionId`、`finalResponse`、`finishReason`、根会话的 `events` 以及全部 `notifications`。启动或握手失败时，`start()` 或第一次 `run()` 会 reject；`close()` 可重复调用，之后的 `run` 都会 reject。精确约定见 [`src/index.ts`](src/index.ts) 与 [`src/types.ts`](src/types.ts)。

常用选项（`GameAgentOptions`）：

| 选项 | 默认值 | 含义 |
|---|---|---|
| `model`、`provider` | `example-flash`、`messages` | SDK 创建的会话使用的模型路由；实际部署需传入 `model` |
| `profile` | `sdk` | 要启动的 profile，例如 `sdk-minimal` |
| `patches` | 无 | 本次启动按顺序应用的 profile 补丁文件 |
| `gameAgentHome` | 继承 | 子进程的 `GAME_AGENT_HOME` |
| `env` | 父进程环境 | 子进程的完整环境；传入对象会替换父进程环境 |
| `gameAgentBin` | 已安装的 CLI | 显式指定 CLI 模块路径 |
| `onUserQuestion` | 无 | 回答向用户提问工具发出的问题 |
| `approvalRequests` | 关闭 | 允许运行时把审批请求发给 `client.onRequest()` |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

### 设计概念

[`src/launch.ts`](src/launch.ts) 从本包解析 `@game-agent/cli/package.json`，要求版本一致，并用当前 Node 可执行文件运行 `bin["game-agent"]` 指向的文件（`lib/main.js`）：`node lib/main.js --profile sdk [--patch …]`。在未构建的源码检出中缺少 `lib/main.js` 时，它通过 tsx 运行 `src/main.ts`，附加 `--conditions=@game-agent/source`，并加入禁用 Typert 加载行的 `src/sdk-source.game-agent.patch.yml`。[`src/client.ts`](src/client.ts) 持有子进程与按行分隔的 JSON-RPC 传输：请求关联、超时、通知订阅，以及依次为协议 `shutdown`、stdin EOF、`SIGTERM`、`SIGKILL` 的关闭阶梯。[`src/api.ts`](src/api.ts) 在其上提供会话、提示提交与结果收集。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共导出 |
| [`src/api.ts`](src/api.ts) | `GameAgent` 与 `RigSession` 运行 API |
| [`src/client.ts`](src/client.ts) | `RigClient` 进程与 JSON-RPC 客户端、错误类 |
| [`src/launch.ts`](src/launch.ts) | CLI 解析与启动参数 |
| [`src/dispose.ts`](src/dispose.ts) | 有界的子进程回收 |
| [`src/types.ts`](src/types.ts) | 选项、通知与 `RunResult` |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`packages/sdk/`](../README.zh.md) — SDK 协议、服务端与客户端的分组概览。
- [`@game-agent/sdk-app`](../../bundle/sdk-app/README.zh.md) — 本客户端启动的 `sdk` profile。
- [`@game-agent/sdk-minimal`](../../bundle/sdk-minimal/README.zh.md) — 独立的最小 profile。
- [`@game-agent/sdk-jsonrpc-server`](../server/README.zh.md) — 协议的服务端。
- [`@game-agent/sdk-protocol`](../protocol/README.zh.md) — 双方共用的线上类型。

-----

<a id="model-experience"></a>
## 模型体验

无，因为本库运行在运行时之外，只发送调用方的提示文本与内容块；模型看到什么由所启动的 profile 决定。

#### KV Cache 影响

无；除调用方提交的提示外，客户端不向系统提示词或消息历史添加任何内容。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

客户端及其启动约定的当前约束。

- **只能新启动运行时**：客户端无法连接已在运行的运行时，总是启动自己的子进程。
- **默认模型是占位名**：不传 `model` 时，会话请求 `example-flash`，实际部署不会提供该模型。
- **要求同版本 CLI**：已安装的 `@game-agent/cli` 必须与本包版本一致，否则启动解析失败。
- **未构建的检出启动较慢**：源码启动会经 tsx 转译整个 profile，可能超过一分钟。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
