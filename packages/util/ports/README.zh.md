---
description: "通过依赖注入传递的副作用端口（Clock、Rng、IdSource），包含生产系统实现及确定性的 ManualClock、SeededRng 与 SequentialIds。"
kind: "package-library"
---

# @game-agent/ports

[English](README.md) | 中文

## 概述

`@game-agent/ports` 定义了 **game-agent** 协议层、行为层、核心层、传输层与集群（fleet）包通过依赖注入获取的显式副作用端口（`Clock`、`Rng`、`IdSource`），避免算法直接读取全局状态。生产组合注入 `systemClock`（`Date.now()`）、`systemRng`（`Math.random()`）与 `systemIds`（`randomUUID()`）；测试与加速模拟则注入确定性的 `ManualClock`、`SeededRng`（32 位 mulberry32）与 `SequentialIds`（`prefix_1`、`prefix_2`…）。`ManualClock.advance` 在传入负数或非有限时长时抛出 `RangeError`。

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

每当核心算法需要获取时间戳、随机数或生成标识符并保持确定性可测时（由 `@game-agent/agent-runtime`、`@game-agent/fleet`、`@game-agent/gateway`、`@game-agent/intent-ledger`、`@game-agent/transport-mcp`、`@game-agent/transport-simulated`、`@game-agent/app` 与 `@game-agent/cli` 消费），选用 `@game-agent/ports`。本包为纯端口与测试辅助库，不提供 kernel（插件内核）插件接口。

### 入口点

在构造器中接收 `Clock`、`Rng` 或 `IdSource`，生产环境传入 `systemClock`/`systemRng`/`systemIds`，测试环境传入 `ManualClock`/`SeededRng`/`SequentialIds`。精确约定见 [`src/index.ts`](src/index.ts)。

```ts
import { ManualClock, SeededRng, SequentialIds } from '@game-agent/ports'

const clock = new ManualClock(1_700_000_000_000)
const rng = new SeededRng(42)
const ids = new SequentialIds()

clock.advance(500) // clock.now() === 1_700_000_000_500
const sample = rng.next() // deterministic in [0, 1)
const id = ids.next('intent') // 'intent_1'
```

`ManualClock.advance` 在参数为负数或非有限数值时抛出 `RangeError`；`SequentialIds` 为每个 `prefix` 维护独立且从 `1` 开始递增的计数器。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明生产端口与确定性测试端口的实现方式；公共约定见[使用本包](#use-this-package)。

### 设计概念

`systemClock`、`systemRng` 与 `systemIds` 分别委托给 `Date.now()`、`Math.random()` 与 `node:crypto` 的 `randomUUID()`（生成 `${prefix}_${randomUUID()}`）。为保证确定性执行，`ManualClock` 维护初始值为 `start`（默认 `0`）的毫秒数，且仅通过 `advance(milliseconds)` 推进；`SeededRng` 将 `seed` 规范化为无符号 32 位整数（`seed >>> 0`），按 mulberry32 算法生成并除以 `4294967296` 映射到 `[0, 1)`；`SequentialIds` 使用 `Map<string, number>` 记录各前缀的当前序号。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `Clock`、`Rng`、`IdSource`、系统实现以及确定性的 `ManualClock`、`SeededRng` 与 `SequentialIds` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [测试策略](../../../docs/testing.zh.md) — 注入端口如何确保模拟运行完全具备确定性。
- [`@game-agent/gateway`](../../protocol/gateway/README.zh.md) — 注入 `Clock`、`Rng` 与 `IdSource` 的协议边界层。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/ports` 仅提供运行时时间、随机性与标识端口，不涉及任何面向模型的提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/ports` 不产生任何提示词内容或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于刻意保持极简的端口接口：

- **`systemIds` 依赖 `node:crypto`**：模块顶层直接导入 `node:crypto` 的 `randomUUID`，在无 polyfill 的纯非 Node 环境中无法直接加载。
- **32 位伪随机状态**：`SeededRng` 采用 32 位 mulberry32 状态机生成 `[0, 1)` 浮点数，面向可复现模拟与抖动（jitter），不适用于密码学安全场景。
- **时间单调不可回退**：`ManualClock.advance` 禁止负数增量，时间一旦推进无法倒拨。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
