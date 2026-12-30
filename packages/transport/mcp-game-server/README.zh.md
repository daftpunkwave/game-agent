---
description: "MCP 服务端绑定：把任何实现 GameService 端口的游戏，按 transport-mcp 的回执与事件游标约定，每个请求服务一个已认证账号。"
kind: "package-library"
---

# @game-agent/mcp-game-server

[English](README.md) | 中文

## 概述

`@game-agent/mcp-game-server` 是 `@game-agent/transport-mcp` 所用游戏协议的服务端一侧。游戏实现与协议无关的 `GameService` 端口；`createMcpGameHandler` 通过 MCP 为每个 HTTP 请求服务一个已认证账号，并提供保留工具 `get_state`、`poll_events` 与 `command_status`。需要把游戏或游戏服务端桥接层暴露给 agent、又不想接触 MCP 类型时选用本库。本库不做认证、不监听端口，也不存储任何数据。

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

实现 `GameService`，创建一个处理器，并在 HTTP 层完成请求认证后调用 `handle(request, accountId)`。

### 何时选用

当游戏、测试替身或真实游戏服务端的桥接层需要让 agent 通过 `McpTransportAdapter` 访问时选用本库。`@game-agent/simulated-game-server` 用它服务模拟游戏。agent 侧无需改代码：工具名、回执（`accepted | rejected | completed`，附 `correlationId` 与 `expectedSettleAt`）、事件页（`cursor`、`events`、`hasMore`、`gap`）与状态都遵循 `transport-mcp` 解析的约定。

### 调用入口

`handle` 返回 Web `Response`。服务抛出异常时，`onError` 收到原始异常，客户端只收到通用错误消息。此时指令可能已经生效。绑定层用 `isError: true` 和 `structuredContent.receipt: 'in-doubt'` 标记这类指令异常，供客户端阻止重复执行。游戏能够确认拒绝时，应返回正常的 `rejected` 回执。

```ts
import { createMcpGameHandler, type GameService } from '@game-agent/mcp-game-server'

const handler = createMcpGameHandler({ service: myGame satisfies GameService, serverName: 'my-game', serverVersion: '1.0.0' })
// In your HTTP layer, after checking the credential and choosing the account:
const response = await handler.handle(request, 'account-1')
```

端口定义见 [`src/game-service.ts`](src/game-service.ts)，工具名与结果结构见 [`src/handler.ts`](src/handler.ts)。

要描述动作的预期行为，可在 `GameService.actions` 返回的动作中设置 `ActionSpec.semantics`。处理器会在 `tools/list` 的 `_meta["game-agent/action"]` 下发布 `semantics`、`consumesResources` 和可选的 `tags`。省略 `semantics` 时，工具保持原有结构。参数 schema 和 `tools/call` 实参均保持不变。游戏仍负责校验每条指令并报告实际结果。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

处理器封装了 `@modelcontextprotocol/server` 的 `createMcpHandler`；本包是唯一导入服务端 SDK 的包。

### 设计要点

- **按请求无状态**：每个 HTTP 请求新建一个底层 MCP `Server`，绑定以 `authInfo.clientId` 传入的账号。客户端重连不需要服务端会话，发送上次的事件游标即可续读。
- `GameService.snapshot()` 可返回完整视图映射或 `{ mode, views, removed? }`。增量更新使用 `mode: 'patch'`，每个 `removed` 条目通过 `{ view, field }` 指定要移除的顶层字段。游戏为聊天记录提供玩家可见的稳定标识 `speakerRef`。游标无法覆盖此前所有事件时，游戏设置 `gap: true`，同时返回仍保留的事件页和下次读取的游标。
- **工具投影**：`tools/list` 先返回保留工具，再返回该账号的动作；与保留工具同名的动作被丢弃。动作参数 schema 即 `ActionSpec` 的 `JsonObjectSchema`。
- **结果**：每个结果都带 `accountId`，同时含文本与结构化内容。动作调用返回服务的回执；`poll_events` 返回服务的事件页并为每条事件加上 `accountId`；`command_status` 把 `CommandStatus` 映射为 `{ status, expectedSettleAt?, outcome?, reason? }`。
- **幂等**：调用的 `_meta["game-agent/idempotencyKey"]` 若是非空字符串，就传给 `GameService.execute`；共享键由 `@game-agent/contracts` 导出，去重由服务负责。

### 源码导航

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 包入口 |
| [`src/game-service.ts`](src/game-service.ts) | `GameService` 端口、回执与事件页 |
| [`src/handler.ts`](src/handler.ts) | `createMcpGameHandler`、保留工具名、结果映射 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/transport-mcp`](../transport-mcp/README.zh.md) — 使用这套约定的 agent 侧适配器。
- [`@game-agent/simulated-game-server`](../simulated-game-server/README.zh.md) — 基于本处理器的完整 HTTP 宿主。
- [传输子系统](../../../docs/subsystems/transport.zh.md) — 回执、游标与状态查询约定。
- [`@game-agent/contracts`](../../protocol/contracts/README.zh.md) — `ActionSpec`、`CommandStatus` 与 `RawGameEvent`。

-----

<a id="model-experience"></a>
## 模型体验

间接影响，通过 `@game-agent/transport-mcp`、`@game-agent/gateway` 与 `@game-agent/decision` 作用：游戏从 `GameService.actions` 返回的动作说明与参数 schema 会成为 `ActionSpec`，决策节点可以把它们提供给模型。

#### KV Cache 影响

无直接影响；游戏的动作列表在各请求间保持稳定时，决策提示词中的工具部分也保持稳定。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

- 只提供工具；不提供 MCP 资源、提示词与服务端通知，因为 agent 按游标拉取事件。
- 处理器信任调用方传入的账号 id；认证、传输安全与限流由 HTTP 宿主负责。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
