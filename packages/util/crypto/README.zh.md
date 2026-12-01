---
description: "零依赖且浏览器安全的 UUID v4 生成（基于 crypto.getRandomValues）与分块 base64 字节编码辅助函数。"
kind: "package-library"
---

# @game-agent/util-crypto

[English](README.md) | 中文

## 概述

`@game-agent/util-crypto` 提供零依赖的 UUID v4 生成（`randomUUID`）与 base64 字节编码（`bytesToBase64`），可在 Node.js、浏览器及局域网明文 HTTP worker 中一致运行。由于浏览器的 `crypto.randomUUID` 仅限于安全上下文，而 `crypto.getRandomValues` 在所有上下文均可用，`randomUUID` 直接基于 `globalThis.crypto.getRandomValues` 构造 RFC 9562 v4 UUID。`bytesToBase64` 按 `32 KiB` 分块调用 `btoa`，避免大缓冲区溢出函数参数上限。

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

当浏览器端安全代码或跨端共享代码需要生成随机 v4 UUID 或将二进制转为 base64 且不引入 Node 专属依赖时，选用 `@game-agent/util-crypto`（由 `@game-agent/commands` 与 `@game-agent/llm` 消费）。本包为纯工具库，不提供 kernel（插件内核）插件接口。

### 入口点

调用 `randomUUID()` 生成 RFC 9562 v4 `Uuid` 字符串，或调用 `bytesToBase64(data)` 生成标准 base64 文本。完整签名见 [`src/index.ts`](src/index.ts)。

```ts
import { bytesToBase64, randomUUID, type Uuid } from '@game-agent/util-crypto'

const id: Uuid = randomUUID()
const encoded = bytesToBase64(new Uint8Array([104, 105])) // 'aGk='
```

两个辅助函数均为同步执行，要求宿主 JavaScript 运行时提供 `globalThis.crypto.getRandomValues` 与 `btoa`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明 RFC 9562 位掩码写入与分块 base64 编码方式；公共约定见[使用本包](#use-this-package)。

### 设计概念

`randomUUID` 通过 `globalThis.crypto.getRandomValues` 填充 16 字节 `Uint8Array`，按 RFC 9562 §5.4 在第 `6` 字节写入版本 `4` 位（`(byte & 0x0f) | 0x40`），在第 `8` 字节写入变体 `10` 位（`(byte & 0x3f) | 0x80`），再格式化为小写连字符十六进制串。`bytesToBase64` 以 `0x8000` 字节（`32768`）为步长切片调用 `String.fromCharCode(...chunk)` 后交给 `btoa`，防止大负载触发调用栈参数数量上限溢出。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `Uuid`、`randomUUID` 与 `bytesToBase64` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/ports`](../ports/README.zh.md) — 当核心算法需要确定性测试 ID 时注入的 `IdSource` 端口（`systemIds`、`SequentialIds`）。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/util-crypto` 仅负责 UUID 生成与 base64 编码，不涉及任何面向模型的提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/util-crypto` 不产生任何提示词内容或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于极简 Web Crypto API 依赖范围：

- **依赖 `globalThis.crypto.getRandomValues` 与 `btoa`**：缺少 Web Crypto `getRandomValues` 或全局 `btoa` 的运行时无法执行本包函数。
- **非确定性且不可注入**：`randomUUID` 固定从 `globalThis.crypto.getRandomValues` 采样；确定性模拟与测试必须改用 `@game-agent/ports` 注入 `IdSource`。
- **仅提供 UUID v4 与标准 base64**：不提供其他 UUID 版本（如 v7）或 base64url 编码。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
