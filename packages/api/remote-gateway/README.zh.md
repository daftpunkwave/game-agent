---
description: "Typert 远程网关调度器（ctx.typertGateway），承载基于 ctx.connection 的一元 RPC 与多路复用 WebSocket 远程流。"
kind: "package-reference"
---

# @game-agent/api-remote-gateway

[English](README.md) | 中文

## 概述

`@game-agent/api-remote-gateway` 实现 `TypertGatewayService`（`ctx.typertGateway`，`inject = ['typert', 'remoteAccess']`），将注册在 `@game-agent/typert-registry` 中的远程服务桥接到 `@game-agent/client-connection` `/api` RPC 与多路复用 WebSocket 流通道（`src/stream-server.ts`）。在执行非所有者调用或转发宿主事件（`REMOTE_EVENT_STREAM_ENDPOINT`）之前，网关先解析受影响资源（`access.ts`）并经过 `ctx.remoteAccess.decide()` 裁决。

## 目录

- [使用本包](#use-this-package)
- [客户端 agent Context 适配器](#client-agent-context-adapter)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

### 何时选择

每当需要通过 `/api` 一元 RPC 与 WebSocket 多路复用流（`REMOTE_STREAM_MUX_PATH`）对外暴露 Typert `@Remote` 控制器时，启用 `@game-agent/api-remote-gateway`。诸如 `@game-agent/api-remotes` 的宿主事件装配器会直接将允许转发的事件推送至 `ctx.typertGateway`。

`./client` 入口是供浏览器页面或 Node 客户端使用的客户端侧（`inject = ['typert', 'connection']`）：其 `apply` 安装 `ctx.remote`，`ctx.remote.$mount` 把某个包生成的 `./remote` 贡献投影到 `ctx.remote.<namespace>` 上。一元方法经 `ctx.connection` 走 HTTP；流方法共享一条带重连与上行帧的多路复用 WebSocket。升级被拒时以 `RemoteStreamCarrierError` 失败；若 socket 实现报告了 HTTP 状态码（Node `ws` 会报告，浏览器不会），它会放在 `status` 中，Node 客户端据此区分凭据被拒（`401`）与宿主不可达。设置 `interactions: 'answer'` 时客户端还会接收并应答转发的宿主事件（`$on`）；设置 `interactions: 'none'` 时只发起调用与打开生成的流方法。

<a id="client-agent-context-adapter"></a>
### 客户端 agent Context 适配器

带有 `agentId` 的转发事件使用通过 `agent` 注册的 Client Context 适配器。

`identity(ctx)` 会把本地 Client Context 映射到宿主侧身份，供客户端到宿主方向的 Remote 调用使用。`resolve(id)` 会把宿主转发的请求映射到服务该身份的本地 Context；返回 `undefined` 表示应答 `next`，把请求留给其他答复端或宿主。返回的 Context 会参与先到先得的分发。

Context 具有作用域所有权时，应返回 Typert-owned Context 值，使网关在转发事件的应答结算后释放它。

Typert 在每个进程中允许每个 key 注册一个客户端适配器。服务多个会话或来源的 Client 应在同一个适配器中组合路由规则，并在不再服务这些 Context 时释放注册。

### 最小配置

`@game-agent/api-remote-gateway` 在 [`src/index.ts`](src/index.ts) 中提供 WebSocket 心跳与流背压缓冲区默认配置：

```yaml
- id: api-remote-gateway
  name: '@game-agent/api-remote-gateway'
  config:
    websocketHeartbeatIntervalMs: 2000
    streamInboxBytes: 262144
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `websocketHeartbeatIntervalMs` | `2000` | WebSocket Ping 保活探测周期（毫秒，`1..2147483647`） |
| `streamInboxBytes` | `262144` | 单个逻辑流上行帧缓存上限，超出即以 `gateway/uplink-overflow` 中止流 |
| `streamOutboxBytes` | `DEFAULT_STREAM_OUTBOX_BYTES` | 单个逻辑流下行 WebSocket 发送字节预算上限 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`TypertGatewayService` 拦截 `ctx.typert` 声明的 `/api` 端点，在触及任何服务实例前先按生成 schema 完成入参校验，调用 `callResources` / `eventResources`（`access.ts`）提取目标资源 ID 供 `ctx.remoteAccess.decide()` 权限裁决，最后派发一元响应或经 `RemoteStreamMuxServer`（`stream-server.ts`、`ws`）承载双向与下行流。`./stream-protocol` 与 `./types` 保持纯客户端安全导出。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `TypertGatewayService`（`ctx.typertGateway`）、`Config`、RPC 拦截与流调度 |
| [`src/access.ts`](src/access.ts) | 从已校验参数抽取 `callResources` 与 `eventResources` 资源标识 |
| [`src/stream-server.ts`](src/stream-server.ts) | 管理流控窗口的 `RemoteStreamMuxServer` WebSocket 多路复用器 |
| [`src/stream-protocol.ts`](src/stream-protocol.ts) | 线协议帧编码器（`REMOTE_STREAM_MUX_PATH`、`./stream-protocol`） |
| [`src/remote-error-codes.ts`](src/remote-error-codes.ts) | 合并至共享远程异常表的网关基础设施故障码 |
| [`src/types.ts`](src/types.ts) | 与底层传输解耦的 `TypertGateway` 请求与错误类型（`./types`） |
| [`src/client/index.ts`](src/client/index.ts) | 客户端入口（`./client`）：`ctx.remote`、`$mount`、`$on`、`$stream` 与 `$host` |
| [`src/client/stream-client.ts`](src/client/stream-client.ts) | `RemoteStreamMuxClient`：多路复用流 WebSocket 的客户端侧；`RemoteStreamCarrierError` 与 `upgradeRefusalStatus` |
| [`src/client/remote-stream.ts`](src/client/remote-stream.ts)、[`src/client/journal-stream.ts`](src/client/journal-stream.ts)、[`src/client/snapshot-stream.ts`](src/client/snapshot-stream.ts) | 可重连逻辑流、日志流与快照流辅助类 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`api/`](../README.zh.md) — 远程网关与领域控制器包组概览。
- [`@game-agent/api-remote-access`](../remote-access/README.zh.md) — 在执行非所有者 RPC 与事件分发前咨询的鉴权服务。
- [`@game-agent/typert-registry`](../../typert/registry/README.zh.md) — `TypertGatewayService` 分发所依据的运行时元数据注册表。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/api-remote-gateway` 仅转发客户端远程 RPC 请求与 WebSocket 流帧，不进入模型提示词或工具列表。

#### KV Cache 影响

本网关调度器完全运行在模型对话外部，对 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

流控上限与传输组装受以下显式边界约束：

- 逻辑流上行缓冲超过 `streamInboxBytes`（默认 `262144` 字节）会立即触发 `gateway/uplink-overflow` 错误断开。
- 必须组合 `typert`、`remoteAccess` 以及提供 `/api` 载体的 `@game-agent/client-connection`（`ctx.connection`）。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
