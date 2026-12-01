---
description: "零依赖环形双端队列 Deque<T>，支持均摊常数时间两端操作、出队即清空槽位引用与稀疏存储自动缩容。"
kind: "package-library"
---

# @game-agent/deque

[English](README.md) | 中文

## 概述

`@game-agent/deque` 提供零依赖的环形双端队列 `Deque<T>`，专用于在异步任务间暂存条目的队列。`pushBack`、`pushFront` 与 `popFront` 均以均摊常数时间运行而无需搬移数组元素，且 `popFront` 会立即清空已出队槽位的引用，防止垃圾回收滞留已完成条目。当有效元素数量降至缓冲区容量的四分之一时，底层存储会减半缩容至最低 `16` 槽位。当元素类型包含 `undefined` 时，应通过 `size` 区分空队列与队列条目。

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

在高频入队出队的 FIFO 队列或工作缓冲中使用 `@game-agent/deque`（由 `@game-agent/inbox` 与 `@game-agent/api-*` 控制器消费），避免 `Array.prototype.shift()` 带来的元素搬移开销或稀疏引用泄漏。本包为纯数据结构库，不提供 kernel（插件内核）插件接口。

### 入口点

实例化 `Deque<T>`，使用 `pushBack` 或 `pushFront` 入队、`popFront` 出队，并通过 `size` 检查数量或调用 `clear` 重置。精确方法约定见 [`src/index.ts`](src/index.ts)。

```ts
import { Deque } from '@game-agent/deque'

const queue = new Deque<string>()
queue.pushBack('first')
queue.pushFront('urgent')

while (queue.size > 0) {
  const item = queue.popFront() // 'urgent', then 'first'
}
```

当 `size === 0` 时 `popFront` 返回 `undefined`；若泛型 `T` 允许 `undefined`，调用方在出队前必须检查 `queue.size`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明环形索引与滞后缩容策略；公共约定见[使用本包](#use-this-package)。

### 设计概念

`Deque<T>` 内部维护初始容量为 `MIN_CAPACITY = 16` 的数组、`head` 索引与 `count` 计数。`pushBack` 与 `pushFront` 在环形缓冲区上取模定位，并在 `count === buffer.length` 时倍增扩容。`popFront` 读取 `buffer[head]` 后立即将其覆写为 `undefined` 以释放对象引用，递进 `head` 并调用 `compact()`：队列为空时重置 `head = 0`，当容量大于 `MIN_CAPACITY` 且 `count <= buffer.length / 4` 时将容量减半。`clear()` 直接分配全新的 `16` 槽位数组。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `Deque` 类（`size`、`pushBack`、`pushFront`、`popFront`、`clear`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/inbox`](../../protocol/inbox/README.zh.md) — 由 `Deque` 支撑的游标寻址有界 `EventInbox`。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/deque` 是内存队列数据结构，不涉及任何面向模型的提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/deque` 不产生任何提示词内容或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于刻意保持精简的队列接口：

- **仅支持队首出队**：`Deque<T>` 仅提供 `pushBack`、`pushFront`、`popFront` 与 `clear`，未实现 `popBack`、`peek`、随机索引或迭代器协议。
- **最低保留 16 槽位数组**：即使为空或调用 `clear()` 后，`Deque` 仍保留长度为 `16`（`MIN_CAPACITY`）的底层数组。
- **不区分空队列返回值与 `undefined` 元素**：空队列调用 `popFront()` 返回 `undefined`，存储 `undefined` 元素的调用方需自行检查 `size`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
