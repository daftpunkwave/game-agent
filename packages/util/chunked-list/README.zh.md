---
description: "持久化仅追加的 64 元素分片列表，单次追加复制受界并支持严格的 Zod JSON 检查点校验。"
kind: "package-library"
---

# @game-agent/chunked-list

[English](README.md) | 中文

## 概述

`@game-agent/chunked-list` 实现持久化仅追加链式分片列表（`ChunkedList<T>`），提供受界复制与 JSON 检查点校验。每次调用 `appendChunkedList` 都会复用未变更的旧分片（chunk），最多仅复制一个 64 元素节点；`iterateChunkedList` 按插入顺序遍历存储值；`chunkedListSchema` 为持久化检查点构建递归严格 Zod schema。当持久化快照需要结构共享时选用本库；它仅支持仅追加增长，不支持随机索引或删除。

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

当跨异步检查点保留不可变的仅追加历史记录且希望避免每次追加都拷贝整个数组时（如 `@game-agent/subagent`），选用 `@game-agent/chunked-list`。本包为纯数据结构库，不提供 kernel（插件内核）插件接口。

### 入口点

空列表以 `undefined` 表示，通过 `appendChunkedList` 追加元素、通过 `iterateChunkedList` 迭代，并用 `chunkedListSchema` 校验持久化的 JSON 节点。完整签名见 [`src/index.ts`](src/index.ts)。

```ts
import { z } from 'zod'
import { appendChunkedList, chunkedListSchema, iterateChunkedList } from '@game-agent/chunked-list'

const list = appendChunkedList(appendChunkedList(undefined, 'a'), 'b')
const items = [...iterateChunkedList(list)] // ['a', 'b']
const schema = chunkedListSchema(z.string())
const parsed = schema.parse(list)
```

`chunkedListSchema` 会拒绝空的 `values` 数组、超过 `64` 项的分片以及未知对象字段；代表空列表的 `undefined` 不属于该非空 schema 范围。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明分片布局与遍历复杂度；公共约定见[使用本包](#use-this-package)。

### 设计概念

`ChunkedList<T>` 保存最新分片（`values` 最多含 `CHUNK_CAPACITY = 64` 项）以及指向旧分片的可选 `previous` 指针。当头节点达到 `64` 项时，`appendChunkedList` 分配通过 `previous` 链接的新分片，否则仅拷贝当前头节点的 `values` 数组。`iterateChunkedList` 使用容量为 `N / 64` 的临时数组收集分片引用并反转，以 `O(N)` 时间按插入顺序产出元素。`chunkedListSchema` 借助 `z.lazy`、`.strict()` 与 `.min(1).max(64)` 校验持久化 JSON 检查点。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `ChunkedList`、`appendChunkedList`、`iterateChunkedList` 与 `chunkedListSchema` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/deque`](../deque/README.zh.md) — 面向 FIFO 工作队列而非持久化结构共享的可变环形队列。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/chunked-list` 是内存与检查点持久化数据结构，不涉及任何面向模型的提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/chunked-list` 不产生任何面向模型的提示词段落或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于刻意保持精简的不可变分片结构：

- **仅支持追加，不支持随机访问或删除**：`ChunkedList<T>` 仅提供追加与正向迭代操作，不支持按索引读取、切片或删除元素。
- **固定 64 元素分片容量**：`CHUNK_CAPACITY` 固定为 `64`，无法按列表或 schema 实例单独配置。
- **非空检查点 schema**：`chunkedListSchema` 仅校验非空 `ChunkedList<T>` 节点；若需序列化空列表（`undefined`），调用方须自行追加 `.optional()`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
