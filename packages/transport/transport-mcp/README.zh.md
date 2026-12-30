---
description: "McpTransportAdapter 库包，将 Streamable HTTP 或 stdio MCP 游戏服务端桥接至 game-agent 的 TransportAdapter 端口。"
kind: "package-library"
---

# @game-agent/transport-mcp

[English](README.md) | 中文

## 概述

`@game-agent/transport-mcp` 基于 Model Context Protocol（MCP）客户端会话实现 `TransportAdapter`，用于连接暴露 MCP 工具的游戏或本地模组桥接服务。调用方传入 `McpTransportConfig`，配置 `streamable-http` 或 `stdio` 连接、用于快照、事件与指令状态的保留工具名，以及可选的消耗资源工具列表。适配器（adapter）将剩余 MCP 工具映射为 `ActionSpec` 定义、归一化结构化或纯文本回执，并按游标（cursor）拉取事件。它会转发每条指令的幂等键，并且仅在配置时声明服务端支持；它不会自动重发指令。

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

在将游戏客户端组合根或测试夹具接入 MCP 服务端时，直接构造 `McpTransportAdapter`。

### 何时选用

当游戏或桥接层通过 HTTP 或 stdio 将动作、状态快照及可选的状态查询或事件端点暴露为 MCP 工具时选用本库。`@game-agent/app` 与 CLI（命令行界面）游戏运行器等消费方（consumer）将其注入 `@game-agent/agent-runtime` 的 `TransportAdapter` 端口；若需无外部进程的离线确定性模拟，请改用 `@game-agent/transport-simulated`。

### 调用入口

使用 `McpTransportConfig` 实例化 `McpTransportAdapter`，并在调用 `listActions()`、`send()`、`snapshot()`、`queryCommand()` 或 `poll()` 前先执行 `connect()`；未连接时调用会抛出错误码为 `'MCP_NOT_CONNECTED'` 的 `GameAgentError`，快照工具报错会抛出 `'MCP_SNAPSHOT_FAILED'`。

```ts
import { McpTransportAdapter } from '@game-agent/transport-mcp'

const adapter = new McpTransportAdapter({
  connection: { kind: 'streamable-http', url: 'http://127.0.0.1:18080/mcp' },
  agentId: 'farmer',
  snapshotTool: 'get_state',
  eventsTool: 'poll_events',
  statusTool: 'command_status',
  resourceConsumingTools: ['buy'],
  honorsIdempotencyKey: true,
  maxPagesPerPoll: 10,
  callTimeoutMs: 5000,
})

await adapter.connect()
const actions = await adapter.listActions()
const snapshot = await adapter.snapshot('farmer')
```

`listActions()` 读取各动作工具的可选元数据 `_meta["game-agent/action"]`。其中包含 `semantics`、`consumesResources` 和可选的 `tags`。旧版服务端可以省略这份元数据。只要服务端或本地 `resourceConsumingTools` 任一方将动作标记为消耗资源，适配器就会保留该标记。元数据不合法时，适配器会关闭连接，动作发现失败。

将 `exportEventCheckpoint()` 的结果与同一账号的运行时状态一起保存。在新连接开始轮询前调用 `restoreEventCheckpoint(state)`。检查点包含服务端定义的 JSON 游标和 `gap` 标记。继续翻页或重启都会保留缺口标记，直到运行时刷新观测、核对未决指令后调用 `acknowledgeEventGap()`。

完整的配置类型、`McpSessionFactory` 注入点与错误码定义请查阅 [`src/index.ts`](src/index.ts)、[`src/adapter.ts`](src/adapter.ts) 与 [`src/session.ts`](src/session.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

`McpTransportAdapter` 将所有 `@modelcontextprotocol/client` 导入隔离在 [`src/session.ts`](src/session.ts) 的窄接口 `McpSession` 背后，确保 SDK 类型不会泄漏到 `TransportAdapter` 边界之外。

### 设计要点

- `listActions()` 先排除 `snapshotTool`、`eventsTool` 和 `statusTool`，再将剩余工具转换为 `ActionSpec`。若 `resourceConsumingTools` 中的名称没有对应的公开动作，动作发现会失败并报错 `MCP_RESOURCE_TOOL_NOT_FOUND`。
- **幂等调用**：`send()` 将 `GameIntent.idempotencyKey` 放入 `_meta["game-agent/idempotencyKey"]`；`honorsIdempotencyKey` 默认是 false，只有服务端会去重时才应开启。适配器不会自动重发指令。
- **派发隔离**：`send()` 将可选的 `GameIntent.dispatchFence` 放入 `_meta["game-agent/dispatchFence"]`。只有游戏服务会用权威状态校验 owner 证明后，才能设置 `supportsDispatchFence`。适配器默认将该能力设为 false。
- **能力声明**：`capabilities` 根据配置设置 `honorsIdempotencyKey` 与 `supportsDispatchFence`，`deliversEvents: config.eventsTool !== undefined` 以及 `canPauseGameTime: config.canPauseGameTime ?? false`。
- `send()` 支持显式回执 `structuredContent.receipt` 取值 `rejected`、`completed`，以及带非空白 `correlationId` 的 `accepted`。工具错误标记为 `in-doubt` 时，适配器抛出 `MCP_COMMAND_UNCERTAIN`。回执值未知、缺少必需的关联 ID，或 `isError` 与 `accepted`、`completed` 冲突时，适配器抛出 `MCP_RECEIPT_INVALID`。这两种错误都会让出站网关将意图标记为 `in-doubt`（状态存疑）。对于没有回执字段的旧工具，适配器将工具错误视为拒绝，将其余结构化或文本响应视为完成。
- `snapshot()` 接受完整的视图映射或显式的 `{ mode, views, removed? }` 快照。`patch` 可用 `{ view, field }` 条目移除顶层字段。显式快照格式错误时抛出 `MCP_SNAPSHOT_INVALID`。
- `poll()` 根据 `hasMore` 最多读取 `maxPagesPerPoll` 页（默认 `10`）。服务端报告缺口时，适配器仍会投递保留的事件。跳过无效事件也会标记缺口。整页投递完成后才推进游标。轮询失败或页面无效时，下次可重读该页。有效聊天记录会保留服务端提供的非空白 `speakerRef`。
- `canQueryCommand` 表示是否配置了 `statusTool`。配置后，`queryCommand()` 会发送 `{ correlationId }`。服务端明确返回的 `unknown` 是一种指令状态。工具调用失败或响应格式错误时，适配器抛出 `MCP_STATUS_FAILED` 或 `MCP_STATUS_INVALID`，供运行时重试查询。

### 源码导航

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 包入口，重新导出适配器与会话模块 |
| [`src/adapter.ts`](src/adapter.ts) | `McpTransportAdapter` 与 `McpTransportConfig` 实现 |
| [`src/session.ts`](src/session.ts) | `McpConnection`、`McpSession` 与 `connectMcpSession` SDK 封装 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [传输分组总览](../README.zh.md) — 对比已提供的 `TransportAdapter` 实现包。
- [传输子系统](../../../docs/subsystems/transport.zh.md) — MCP 回执、事件轮询与模拟游戏的协议约定。
- [新增游戏适配器](../../../docs/cookbook/adding-a-game-adapter.zh.md) — 实现自定义游戏适配器与可见性策略的指南。
- [`@game-agent/contracts`](../../protocol/contracts/README.zh.md) — 定义 `TransportAdapter`、`GameIntent` 与 `RawGameEvent`。

-----

<a id="model-experience"></a>
## 模型体验

间接影响，通过 `@game-agent/gateway` 与 `@game-agent/decision` 作用：`McpTransportAdapter` 提供 `ActionSpec` 定义、原始快照与拉取事件，经 `IngressGateway` 裁剪后交由行为树（behavior tree）或 `DecisionEngine` 向模型暴露所选动作。

#### KV Cache 影响

无直接影响；仅当 `decision` 节点白名单显式选中由 `listActions()` 发现的动作时，对应动作定义才会进入下游模型工具列表。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/adapter.ts`](src/adapter.ts) 与 [`src/session.ts`](src/session.ts) 源码验证的当前限制如下：

- 即使开启 `honorsIdempotencyKey`，适配器也不会自动重试指令；若以后增加独立重试策略，幂等键可让服务端安全去重。
- 事件投递仅依赖通过 `eventsTool` 进行游标轮询（`poll()`）；由于 MCP 服务端推送通知缺少载荷与断流重放保障，本适配器不订阅推送通知。
- 新适配器的游标从 `null` 起步。宿主负责持久化检查点。服务端已经丢弃的事件无法通过适配器找回。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
