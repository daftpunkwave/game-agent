---
description: "共享线协议库（@game-agent/sdk-protocol）：基于 Node 流的换行分隔 JSON-RPC 2.0 传输实现，以及请求、结果与通知类型映射表。"
kind: "package-library"
---

# @game-agent/sdk-protocol

[English](README.md) | 中文

## 概述

`@game-agent/sdk-protocol` 提供由 `@game-agent/sdk-jsonrpc-server` 与进程外 SDK 客户端共用的 `JsonRpcLineTransport` 及命名 TypeScript 线协议类型映射。包含 `id` 与 `method` 的帧作为请求派发，仅含 `id` 的帧结算等待中的响应，仅含 `method` 的帧通过调用方持有的 `Readable` 与 `Writable` 流投递通知。在实现或测试 SDK 传输客户端/服务端且无需加载 Kernel 插件时使用本库。传输一旦关闭或结束，后续 `request()` 调用将永久拒绝。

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

在 [`@game-agent/sdk-jsonrpc-server`](../server/README.zh.md)、TypeScript SDK 客户端或线协议级测试中导入 `@game-agent/sdk-protocol`，以使用 `JsonRpcLineTransport`（`JsonRpcTransportPeer`）以及 `RigSdkRequestMap`、`RigSdkNotificationMap`、`RigSdkHostRequestMap` 与 `RigSdkClientRequestMap` 等精确类型。

### 入口点

基于一对 Node 流构造 `JsonRpcLineTransport`，安装处理器并调用 `start()` 即可收发强类型请求与通知：

```ts
import { JsonRpcLineTransport } from '@game-agent/sdk-protocol'

const transport = new JsonRpcLineTransport(inputStream, outputStream)
transport.onRequest(async (method, params) => {
  if (method === 'initialize') return { serverInfo: { name: 'game-agent-sdk-runtime', version: '0.0.1' } }
  throw new Error(`Unhandled method: ${method}`)
})
transport.start()
```

成功响应会以 `frame.result` 兑现出站 `request()` Promise；错误响应抛出携带 `code`、`message` 与可选 `data` 的 `JsonRpcResponseError`，流关闭则抛出普通 `Error`。统一导出见 [`src/index.ts`](src/index.ts)，帧解析行为见 [`src/transport.ts`](src/transport.ts)，线协议类型见 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

`JsonRpcLineTransport` 使用 `StringDecoder` 解码 UTF-8 数据块，按 `\n` 切分并忽略空行、无法通过 `JSON.parse` 的畸形行或非对象帧。出站请求生成 `req_<uuid>` 标识符并在结算或 `AbortSignal` 取消时解绑监听器；入站请求的非纯对象 `params`（数组或标量）折叠为 `{}`，缺少 `requestHandler` 时返回 `-32601`，处理器抛错则返回 `-32603`。`flush()` 通过写入空字符串栅栏等待先前输出回调完成而不发射额外字节；`close()` 解绑输入监听器并拒绝所有未决请求。

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 传输类与线协议类型的公共导出入口 |
| [`src/transport.ts`](src/transport.ts) | 基于 `Readable`/`Writable` 的 `JsonRpcLineTransport`、`JsonRpcResponseError` 与 `JsonRpcTransportPeer` |
| [`src/types.ts`](src/types.ts) | 请求、响应、审批、提问、工作目录与通知线协议类型映射 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/sdk-jsonrpc-server`](../server/README.zh.md) — 实现 `RigSdkRequestMap` 所有方法的服务端插件。
- [`@game-agent/session`](../../core/session/README.zh.md) — `session.event` 实时推送的 `SessionEvent` 与 `SessionId` 定义。
- [`@game-agent/user-questions`](../../interaction/user-questions/README.zh.md) — `SdkUserQuestion*` 镜像的提问与回答结构。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `@game-agent/sdk-protocol` 仅在模型提示词与工具之外提供流式 JSON-RPC 帧传输及 TypeScript 线协议类型。

#### KV Cache 影响

无；传输序列化与协议类型定义不涉及模型上下文或消息历史。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

`@game-agent/sdk-protocol` 当前存在以下已验证限制：

- 畸形行与无监听通知会被静默忽略：非法 JSON 帧不会返回错误响应，未注册请求处理器返回 `-32601`，而处理器抛错统一收敛为 `-32603` 错误消息。
- 永久关闭失败锁存：一旦触发 `close()`、输入 `'end'` 或 `'error'`，`JsonRpcLineTransport` 会锁定首个失败原因并永久拒绝后续 `request()`，再次调用 `start()` 亦不会重置。
- 单处理器槽位：`onRequest()` 与 `onNotification()` 会覆盖此前注册的处理器，不支持多路监听。
- 流生命周期归调用方所有：`close()` 仅解绑监听器并失败在途等待，不会销毁或关闭传入的 `input` / `output` 流。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
