---
description: "无状态且重复安装安全的名义类型标记（Branded、BrandedNumber）与零开销辅助函数（brandString、brandNumber）。"
kind: "package-library"
---

# @game-agent/brand

[English](README.md) | 中文

## 概述

`@game-agent/brand` 提供仅存在于编译期的名义原始类型标记（`Branded`、`BrandedNumber`）与转换辅助函数（`brandString`、`brandNumber`），防止结构相同但领域语义不同的字符串或数字在类型层面混用。由于本包不持有任何运行时状态或真实 symbol 实例，即使多份安装并存，生成的类型依然完全兼容。比较、日志记录与 JSON 序列化保持原生字符串和数字行为，零运行时开销。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

### 适用场景

在运行时、API、存储或客户端包中定义领域专属标识或数字计数器（例如 `SessionId`、`ToolCallId` 或 `FileDragHandle`）时选用 `@game-agent/brand`。本包为纯类型与转换库，不包含运行时校验或 kernel（插件内核）插件接口。

### 入口点

使用 `Branded<B>` 或 `BrandedNumber<B>` 声明标记类型别名，并在领域边界处通过 `brandString` 或 `brandNumber` 包装已校验的值。精确类型定义见 [`src/index.ts`](src/index.ts)。

```ts
import { brandNumber, brandString, type Branded, type BrandedNumber } from '@game-agent/brand'

type SessionId = Branded<'SessionId'>
type SequenceNo = BrandedNumber<'SequenceNo'>

const sessionId = brandString<SessionId>('sess_123')
const seq = brandNumber<SequenceNo>(1)
```

`brandString` 与 `brandNumber` 在运行时原样返回底层原始值，自身不执行格式校验。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明零运行时开销的名义类型机制；公共约定见[使用本包](#use-this-package)。

### 设计概念

`Branded<B>` 与 `BrandedNumber<B>` 将 `string` 或 `number` 与 `{ readonly [BRAND]: B }` 求交集，其中 `BRAND` 为 TypeScript 编译期完全擦除的 `declare const BRAND: unique symbol`。由于运行时不会创建或检查任何 symbol 属性，值始终保持为普通原始类型，即使 `node_modules` 中存在多份包副本也彼此兼容。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `Branded`、`BrandedNumber`、`brandString` 与 `brandNumber` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/util-file-drag`](../file-drag/README.zh.md) — 使用 `FileDragHandle` 与 `FileDragRequestId` 标记的典型消费方。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/brand` 仅提供编译期 TypeScript 名义类型标记，不涉及任何运行时提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/brand` 不产生任何面向模型的提示词内容或工具 schema。

<a id="dev-note"></a>
## 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
