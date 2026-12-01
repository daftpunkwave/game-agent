---
description: "零依赖超时算术（clampTimeout）、基于 AbortSignal 的 deadline 与 idleWatchdog 定时器，以及 TimeoutReason 归类。"
kind: "package-library"
---

# @game-agent/timeout

[English](README.md) | 中文

## 概述

`@game-agent/timeout` 为 **game-agent** 的 LLM（大语言模型）、工具、API 与子进程包提供共享超时算术、`AbortSignal` 信号融合与超时归类。`clampTimeout` 依据后端上限校验正有限延迟，`deadline` 将可选的上游 `AbortSignal` 与携带能力专属 `TimeoutReason` 的 `setTimeout` 融合，而 `idleWatchdog` 为 `AsyncIterator.next()` 提供仅在等待期间计时的可重装看门狗。`timeoutOf` 从信号或捕获的中止错误中提取匹配的 `TimeoutReason`。本库仅通过 `AbortSignal` 通知，具体停止工作由调用方负责。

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

### 适用场景

当需要将调用方取消信号与绝对截止时间或流式空闲超时组合时（由 `@game-agent/llm`、`@game-agent/llm-messages`、`@game-agent/tool-call-timeout-policy`、`@game-agent/tool-fs-search`、`@game-agent/jobs-local`、`@game-agent/ptc-runtime-node`、`@game-agent/subprocess-local` 与 `@game-agent/api-*` 消费），选用 `@game-agent/timeout`。本包为纯计时工具库，不提供 kernel（插件内核）插件接口。

### 入口点

使用 `clampTimeout` 校验延迟，创建作用域 `deadline`（支持 `using` 自动释放）或 `idleWatchdog`，并通过 `timeoutOf` 识别超时原因。完整签名见 [`src/index.ts`](src/index.ts)。

```ts
import { clampTimeout, deadline, timeoutOf } from '@game-agent/timeout'

const ms = clampTimeout(requestedMs, 30_000, 120_000)
using limit = deadline(upstreamSignal, ms, 'BASH_TIMEOUT')
try {
  await runCommand({ signal: limit.signal })
} catch (error) {
  const timeout = timeoutOf(limit.signal, 'BASH_TIMEOUT')
  if (timeout !== undefined) { /* handle timeout.timeoutMs */ }
  throw error
}
```

`clampTimeout` 在传入非正数或非有限值时直接抛错（`0` 不会关闭超时），而 `deadline` 将 `timeoutMs <= 0` 作为内部无定时器哨兵，仅转发 `upstream` 信号。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明 `AbortSignal.any` 竞态语义与 `idleWatchdog` 等待机制；公共约定见[使用本包](#use-this-package)。

### 设计概念

`assertTimerDelay` 将有效定时器延迟限定在 `(0, MAX_TIMER_DELAY_MS]`（`2_147_483_647` ms，Node 有符号 32 位 `setTimeout` 上限）内。`deadline` 创建独立 `AbortController` 在到期时以 `new TimeoutReason(code, timeoutMs)` 中止，并通过 `AbortSignal.any([upstream, timer.signal])` 合并信号，确保先触发的一方决定 `signal.reason`，从而让 `timeoutOf` 能够区分本地超时、上游取消及不同 `code` 的嵌套超时。`idleWatchdog` 仅在 `next(iterator)` 挂起等待结果期间启动定时器（可通过 `pulse()` 在无数据产出但有传输活动时续期），并将 `iterator.next()` 与超时 Promise 竞速，保证未响应的迭代器在空闲期满时立即拒绝。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `TimeoutReason`、`MAX_TIMER_DELAY_MS`、`clampTimeout`、`deadline`、`idleWatchdog` 与 `timeoutOf` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/tool-call-timeout-policy`](../../guard/timeout-policy/README.zh.md) — 基于 `@game-agent/timeout` 构建的超时守卫插件。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/timeout` 仅管理中止信号与截止时间算术，不涉及任何面向模型的提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/timeout` 不产生任何提示词内容或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于定时器数值上限与纯信号通知边界：

- **仅通过信号通知，不直接终止任务**：`deadline` 与 `idleWatchdog` 不会主动杀死子进程、关闭套接字或中止迭代器；调用方须监听 `signal` 并自行清理被放弃的等待。
- **32 位定时器上限（`MAX_TIMER_DELAY_MS`）**：受 Node.js `setTimeout` 限制，武装定时器的延迟不得超过 `2_147_483_647` ms（约 24.8 天），避免被系统截断为 `1` ms。
- **`idleWatchdog.next()` 不可并发调用**：在前一个 `next()` 尚未结算时再次调用或释放后调用会直接抛出错误。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
