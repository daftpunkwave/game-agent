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

完整的配置类型、`McpSessionFactory` 注入点与错误码定义请查阅 [`src/index.ts`](src/index.ts)、[`src/adapter.ts`](src/adapter.ts) 与 [`src/session.ts`](src/session.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

`McpTransportAdapter` 将所有 `@modelcontextprotocol/client` 导入隔离在 [`src/session.ts`](src/session.ts) 的窄接口 `McpSession` 背后，确保 SDK 类型不会泄漏到 `TransportAdapter` 边界之外。

### 设计要点

- **工具到动作的投影**：`listActions()` 过滤掉 `snapshotTool`、`eventsTool` 与 `statusTool`，将剩余工具转换为 `ActionSpec`，并为出现在 `resourceConsumingTools` 中的工具标记 `consumesResources: true`。若配置的动作未被服务端公开，启动时会失败。
- **幂等调用**：`send()` 将 `GameIntent.idempotencyKey` 放入 `_meta["game-agent/idempotencyKey"]`；`honorsIdempotencyKey` 默认是 false，只有服务端会去重时才应开启。适配器不会自动重发指令。
- **能力声明**：`capabilities` 根据配置设置 `honorsIdempotencyKey`，`deliversEvents: config.eventsTool !== undefined` 以及 `canPauseGameTime: config.canPauseGameTime ?? false`。
- **回执归一化**：`send()` 优先解析 `structuredContent.receipt`（`'accepted'` 必须附带字符串 `correlationId`，其余为 `'rejected'` 或 `'completed'`），否则按 `isError` 回退为 `'rejected'` 或以纯文本作为 `'completed'`；`'accepted'` 缺少 `correlationId` 时抛出 `GameAgentError`（`'MCP_RECEIPT_INVALID'`）。
- **拉取式事件与状态查询**：`poll()` 最多按 `maxPagesPerPoll`（默认 `10`）页数读取 `hasMore`，映射有效的 `playerText` 条目并更新 `eventCursor`。若仍有后续页，runtime 会被唤醒并再次执行；`queryCommand()` 调用 `statusTool`（传入 `{ correlationId }`），未配置或非对象结果时返回 `{ kind: 'unknown' }`。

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
- `eventCursor` 在每个适配器实例内存中以 `null` 起步，不会跨进程重启持久化。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
