---
description: "绑定 fiber 生命周期的定时器服务（@game-agent/kernel-timer）：将 timeout、interval、throttle 与 debounce 混入 ctx，并在卸载时自动释放。"
kind: "package-reference"
---

# @game-agent/kernel-timer

[English](README.md) | 中文

## 概述

`@game-agent/kernel-timer` 提供 `ctx.timer`（`TimerService`），将 `timeout`、`interval`、`throttle` 与 `debounce`（及已弃用的 `setTimeout`/`setInterval` 别名）直接混入每个 `@game-agent/kernel` `Context`。所有定时器、Promise、异步迭代器与节流防抖包装函数都会在调用方上下文上注册 `ctx.effect()` 清理钩子，因此卸载或重载插件 fiber 时会自动清除活跃句柄并拒绝未完成的等待 Promise。插件内的瞬态定时操作一律选用本包；需要跨重启留存的持久化定时提醒请改用 `@game-agent/schedule`。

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

在根 `Context` 上挂载一次 `@game-agent/kernel-timer`，插件即可安全调用受 fiber 生命周期保护的 `ctx.timeout()`、`ctx.interval()`、`ctx.throttle()` 与 `ctx.debounce()`。

### 适用场景

当插件需要内存态短生命周期定时器、异步延时（`await ctx.timeout(ms)`）、定时异步迭代流（`for await (const _ of ctx.interval(ms))`）或随 fiber 自动销毁的防抖/节流回调时，选用 `@game-agent/kernel-timer`。若需跨进程重启持久化定时提醒，请改用 [`@game-agent/schedule`](../../schedule/schedule/README.zh.md)。

### 最小配置

在 Kernel YAML 中挂载 `@game-agent/kernel-timer`（无 `Config` 配置项）：

```yaml
- id: timer
  name: '@game-agent/kernel-timer'
```

[`src/index.ts`](src/index.ts) 混入 `Context` 的方法如下：

| 方法 | 签名摘要 | 释放行为 |
|---|---|---|
| `ctx.timeout` | `(cb, delay) => dispose` 或 `(delay) => Promise<void>` | 清除 `setTimeout`；Promise 版本以 `'Context has been disposed'` 拒绝 |
| `ctx.interval` | `(cb, delay) => dispose` 或 `(delay) => AsyncIterableIterator<void>` | 清除 `setInterval`；释放时拒绝所有挂起的迭代器等待者 |
| `ctx.throttle` | `(cb, delay, noTrailing?) => Scheduled` | 清除待执行的尾触发定时器并忽略后续调用 |
| `ctx.debounce` | `(cb, delay) => Scheduled` | 清除待执行定时器并忽略后续调用 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明 `TimerService` 如何将定时器绑定至调用方 fiber；用法见[使用本包](#use-this-package)。

### 设计概念

`TimerService` 继承 `Service`，以 `'timer'` 注册自身并调用 `ctx.mixin('timer', ['timeout', 'interval', 'throttle', 'debounce', 'setTimeout', 'setInterval'])`。得益于 `Service` 与 `ReflectService` 的调用方上下文追踪机制，下游插件调用 `ctx.timeout(...)` 时，`ctx.effect()` 会直接注册在调用方自身的 `Context` 上，而非 `TimerService` 的根 fiber 上。基于 Promise 的 `timeout(delay)` 与基于异步迭代器的 `interval(delay)` 在调用方 fiber 提前卸载时会以 `new Error('Context has been disposed')` 拒绝挂起中的调用者。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `TimerService`（`ctx.timer`）、`Context` 类型扩展与混入注册 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/kernel/`](../README.zh.md) — 微内核分组总览。
- [`@game-agent/kernel`](../kernel/README.zh.md) — `Service`、`ctx.mixin()` 与 `ctx.effect()` 生命周期保障。
- [`@game-agent/kernel-hmr`](../hmr/README.zh.md) — 使用 `ctx.debounce()` 合并高频文件变更事件。
- [`@game-agent/schedule`](../../schedule/schedule/README.zh.md) — 面向持久化定时提醒的宿主级调度替代方案。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/kernel-timer` 仅提供绑定 fiber 生命周期的 JavaScript 定时器原语，不含面向模型的提示词或工具。

#### KV Cache 影响

无。`@game-agent/kernel-timer` 不生成任何 LLM 消息、系统提示词或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了内存级 JavaScript 定时器的固有边界：

- **仅限内存态定时**：进程退出或 fiber 卸载时活跃定时器会立即销毁，无持久化恢复能力。
- **受制于 Node.js `setTimeout`/`setInterval` 32 位延时上限**：延时参数直接透传至底层 `setTimeout` 与 `setInterval`，未做长延时分段处理。
- **保留已弃用的 `setTimeout`/`setInterval` 别名**：`ctx.setTimeout` 与 `ctx.setInterval` 仅作为 `@deprecated` 别名保留，内部直接转发至 `timeout()` 与 `interval()`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
