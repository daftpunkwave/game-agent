---
description: "提供经过鉴权的 /api HTTP/Fetch RPC 桥接、Peer 准入控制、DNS 重绑定校验与客户端重连策略。"
kind: "package-reference"
---

# @game-agent/client-connection

[English](README.md) | 中文

## 概述

`@game-agent/client-connection` 将 `/api` 前缀下的 Node HTTP 请求桥接为可供宿主控制器与浏览器客户端共享的鉴权 Fetch/RPC 通道。该包提供 `HostConnectionService`（`ctx.connection`）、`ConnectionAuthentication`（`ctx['connection.authentication']`）、受信任来源检查（`isTrustedApiRequest`）、浏览器端 `createWebConnectionRpc` 以及可同步给客户端的重连退避配置 `recovery`。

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

### 何时选择

当需要通过 `/api` 向浏览器或外部鉴权客户端暴露宿主 RPC 与 HTTP Fetch 路由时，选用 `@game-agent/client-connection`。通常需配合 [`@game-agent/host-authentication-token`](../../host/authentication-token/README.zh.md) 等认证提供方完成 `Peer` 身份准入。

在客户端侧，`./client` 入口为浏览器页面或 Node 客户端提供 `ctx.connection`：`installConnection(ctx, options)` 安装一元 Remote 方法的 HTTP 调用、WebSocket 工厂、可订阅的连接代次与恢复状态，以及带退避的重连循环。`ClientTransportHooks` 选择物理载体：Node 客户端传入 `fetch`、`createWebSocket` 与 `streamBaseUrl`，测试则传入 [`@game-agent/remote-mock`](../../test-support/remote-mock/README.zh.md) 这类已解码的 `rpc`。宿主会在 API 凭据所属的 socket 关闭时将其作废，因此 Node 客户端还要传入 `beforeConnect`：重连循环在每次重试前等待它，由它重新用启动令牌换取凭据；在其中抛出 `ConnectionRejectedError` 会让循环停在终止状态 `rejected`，其他失败则按退避重试。浏览器页面不传，因为其会话 cookie 不随 socket 断开而失效。可选的 `onDiagnostic` 回调会收到重连/就绪消息和凭据刷新错误。省略该回调时 Connection 保持静默；浏览器 `apply` 会显式传入 `console.warn` 包装函数。Node 客户端可以提供自己的 sink 来格式化或抑制诊断。安装时提供的 `onDiagnostic` 回调负责每次 `start` 的诊断；仅在安装回调缺省时才使用单次启动的回调。客户端 `apply` 依据页面地址与宿主同步的 `recovery` 时序为所服务的页面安装载体。

### 最小配置

在内核配置中挂载 `client-connection`（[`src/index.ts`](src/index.ts) 与 [`src/recovery-config.ts`](src/recovery-config.ts) 已为全部字段提供默认值）：

```yaml
- id: client-connection
  name: '@game-agent/client-connection'
  config:
    trustedHosts: []
    maxRequestBodyBytes: 20971520
    recovery:
      backoffBaseMs: 500
      backoffFactor: 2
      backoffMaxMs: 10000
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `trustedHosts` | `[]` | DNS 重绑定信任围栏允许的非回环 `Host` 请求头白名单 |
| `maxRequestBodyBytes` | `DEFAULT_MAX_REQUEST_BODY_BYTES` | 单次请求体字节上限；若同时挂载 `ctx.attachments` 会校验其是否容纳附件配额 |
| `recovery` | `{ backoffBaseMs: 500, backoffFactor: 2, backoffMaxMs: 10000, generationReadyWarnMs: 3000, ... }` | 同步至浏览器客户端的易变重连退避时间配置 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

到达 `API_PATH`（`/api`）的请求会依次经过 `assertTrustedAuthority`（防御 DNS 重绑定与未授权来源）、`ConnectionAuthentication` 凭证核验以及 `connection/request` 瀑布流拦截事件，随后进入 `bridge()`（`http-bridge.ts`）。`HostConnectionService` 负责注册 RPC 与 Fetch 路由并签发传递至 `invocation.peer` 的 `Peer` 主体；若挂载了 `@game-agent/attachment`，启动时还会核验请求体上限足以承载图片 base64 编码开销。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口（`name = 'client-connection'`）、`Config` 模式、`connection/request` 事件与导出汇总 |
| [`src/rpc-host.ts`](src/rpc-host.ts) | 实现 `HostConnectionService`（`ctx.connection`），管理 RPC 与 Fetch 路由 |
| [`src/authentication.ts`](src/authentication.ts) | 实现 `ConnectionAuthentication` 有序凭证验证服务 |
| [`src/api-request-trust.ts`](src/api-request-trust.ts) | 实现 `assertTrustedAuthority` 与来源主机安全围栏 |
| [`src/http-bridge.ts`](src/http-bridge.ts) | Node `IncomingMessage` 与 WHATWG `Request` 桥接器 |
| [`src/client/index.ts`](src/client/index.ts) | 客户端入口（`./client`）：`installConnection`、`apply`、`ClientTransportHooks` 及作为 `ctx.connection` 安装的 `ConnectionHandle` |
| [`src/client/connection.ts`](src/client/connection.ts) | `ConnectionController`：连接代次就绪、取消、重连循环，以及 `beforeConnect` 凭据刷新与 `ConnectionRejectedError` |
| [`src/client/socket.ts`](src/client/socket.ts) | 为浏览器、桌面与带鉴权的 Node 载体选择 WebSocket |
| [`src/client/rpc.ts`](src/client/rpc.ts) | 浏览器侧 `createWebConnectionRpc` 调用辅助函数 |
| [`src/recovery-config.ts`](src/recovery-config.ts) | `ConnectionRecoveryConfigSchema` 与有限 `backoffFactor` 校验 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`client/`](../README.zh.md) — 客户端连接与上传包组概览。
- [`@game-agent/host-webserver`](../../host/webserver/README.zh.md) — 承载 `/api` 路由的底层 HTTP 服务插件。
- [`@game-agent/api-remote-gateway`](../../api/remote-gateway/README.zh.md) — 挂载在 `ctx.connection` 上的 Typert 远程调度器。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/client-connection` 仅运行在客户端与宿主之间的 HTTP/RPC 传输层，不向模型注入提示词或工具。

#### KV Cache 影响

本包仅搬运网络传输帧而不介入模型上下文构造，对 KV Cache 复用无影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

当前信任检查与载荷容量校验遵循严格默认值：

- `isTrustedApiRequest` 默认拒绝未列入 `trustedHosts` 的非回环主机名请求。
- 若 `maxRequestBodyBytes` 小于 `ctx.attachments.imageLimits.maxMessageImageBytes` 所需的 base64 请求信封空间，插件会在加载阶段直接失败退出。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
