---
description: "面向客户端测试、按端点命名的 Typert Remote 流量 mock：按 <namespace>/<method> 登记一元应答与流脚本，并提供实时流控制、调用日志与 Connection 载体接口。"
kind: "package-library"
---

# @game-agent/remote-mock

[English](README.md) | 中文

## 概述

`@game-agent/remote-mock` 在客户端测试中替代正在运行的宿主。`RemoteMock.create()` 返回一个 mock，其 `$events` 流会发送一个就绪帧；测试通过 `unary` 登记一元应答、通过 `stream` 登记流脚本，或通过 `load` 一次登记整张表，再经由 `streams` 驱动已打开的流并检查 `log`。其 `rpc` 接口正是 `installConnection` 接受的已解码载体，因此整个客户端装配都会与 mock 而非 HTTP 通信。本包不导入任何 DOM、React 或 Node 模块。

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

### 何时使用

在通过 `ctx.remote` 或 `ctx.connection.rpc` 调用 Remote 方法的 Vitest 客户端测试中使用本包，[`@game-agent/api-remote-gateway`](../../api/remote-gateway/README.zh.md) 的客户端测试即是如此。模型 HTTP 流量请改用 [`@game-agent/llm-mock-server`](../llm-mock-server/README.zh.md)。

### 入口点

创建 mock、安装其载体、驱动客户端，然后推送流数据并检查未匹配请求；导出接口见 [`src/index.ts`](src/index.ts)。

```ts
import { installConnection } from '@game-agent/client-connection/client'
import { RemoteMock, ok, openStream } from '@game-agent/remote-mock'

const mock = RemoteMock.create()
  .unary('session/list', ok({ items: [] }))
  .stream('session/control', openStream([{ type: 'baseline' }]))
installConnection(ctx, { transport: { rpc: mock.rpc } })

mock.streams.push('session/control', { type: 'update' })
mock.assertNoUnmatched()
```

请求没有登记规则的端点会以 `remote-mock: no rule for <endpoint>` 失败并被记为未匹配；`assertNoUnmatched()` 会抛出包含未匹配端点与已登记端点的错误。`mock.remote.<namespace>.<method>` 是每个端点对应的 Vitest mock，用于一次性覆盖与调用检查。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

每个端点要么是一元调用，要么是流：经 `stream` 声明后 `modeOf` 即报告为流，未登记的端点按一元调用分派。登记的默认规则位于每个端点的 `@vitest/spy` 原生 mock 之下，`mockReset()` 会恢复读取当前默认规则的实现。一元处理函数接收去掉末尾 `AbortSignal` 的位置参数，其返回值原样作为应答。`rpc.call` 接受数组形式（生成的代理）或单个对象形式（网关自身端点）的 `{ args }`，并在其信号中止时拒绝。流脚本接收打开参数与一个 `StreamHandle`（`push`、`end`、`fail`、`signal`、`uplink`）；`streams.opened` 与 `streams.drained` 让测试等待流被打开与被消费。

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公开导出 |
| [`src/remote-mock.ts`](src/remote-mock.ts) | `RemoteMock`、`ok`、`RemoteTable`、`OpenStreams` 与 `rpc` 载体接口 |
| [`src/streams.ts`](src/streams.ts) | `StreamScript` 构造器（`frames`、`openStream`）、带队列的 `MockStream`、`MockClientStream`、`streamHandle` 与 `streamMethod` |
| [`src/log.ts`](src/log.ts) | `MockLog`：一元调用、流打开、请求与未匹配请求 |
| [`src/remote-proxy.ts`](src/remote-proxy.ts) | `mock.remote` 背后的惰性命名空间代理与 `MockedRemote` 类型 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`test-support/`](../README.zh.md) — 测试套件、mock 与回放辅助包分组总览。
- [`@game-agent/client-connection`](../../client/connection/README.zh.md) — mock 所填充的 `rpc` 钩子所在的客户端载体。
- [`@game-agent/api-remote-gateway`](../../api/remote-gateway/README.zh.md) — 其测试基于本 mock 运行的 Remote 客户端。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/remote-mock` 只在测试中应答客户端 Remote 调用，从不执行推理或格式化模型提示词。

#### KV Cache 影响

本 mock 从不与推理服务器通信，因此对 KV Cache 无影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 值按原样返回：mock 不按生成的 Typert schema 校验参数或结果，且 `rpc.call` 不加检查地把登记值当作结果信封，因此成功值需用 `ok` 包装。
- `@vitest/spy` 是运行时依赖，因此本包只用于测试，不应进入生产装配。
- `streams.drained()` 在消费者从队列取走条目时即视为已消费，即便消费者仍在处理该条目；无人读取的流永远不会被视为消费完毕。

### 开发备注

<a id="dev-note"></a>

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
