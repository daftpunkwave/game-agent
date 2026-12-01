---
description: "相对于调用方解析的 createLazyRequire 延迟加载器，仅缓存成功的 CommonJS 加载并允许失败后重试。"
kind: "package-library"
---

# @game-agent/lazy-require

[English](README.md) | 中文

## 概述

`@game-agent/lazy-require` 提供 `createLazyRequire`，用于在 Node.js 宿主包中相对于调用方按需加载可选或原生 CommonJS 依赖。它封装了 Node 的 `createRequire(parentURL)`，以调用方所在包而非 `@game-agent/lazy-require` 为基准解析依赖，推迟到首次调用时才真正加载，且仅缓存成功结果，使加载失败在修复安装后仍可重试。适用于平台专属或较重的可选绑定；本包不提供 kernel（插件内核）插件接口。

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

当需要按需加载可选原生模块或 CommonJS 模块且避免在未走到的路径上付出启动开销时（由 `@game-agent/api-terminal-controller`、`@game-agent/attachment-local`、`@game-agent/sandbox-windows-acl`、`@game-agent/subprocess-local`、`@game-agent/win32-process` 与 `@game-agent/terminal-bash` 消费），选用 `@game-agent/lazy-require`。本包为纯工具库，不提供 kernel 插件接口。

### 入口点

向 `createLazyRequire<T>` 传入调用方 `package.json` 中声明的依赖说明符及 `import.meta.url`，再在需要时调用返回的加载函数。完整签名见 [`src/index.ts`](src/index.ts)。

```ts
import { createLazyRequire } from '@game-agent/lazy-require'

const loadSqlite = createLazyRequire<typeof import('node:sqlite')>('node:sqlite', import.meta.url)
const sqlite = loadSqlite()
```

返回函数会在首次成功加载时缓存模块结果；若 `require(specifier)` 抛错，`loaded` 保持 `false`，后续调用仍会重新尝试加载而不会缓存失败结果。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明相对于调用方的模块解析与失败安全缓存；公共约定见[使用本包](#use-this-package)。

### 设计概念

`createLazyRequire` 在工厂创建阶段调用一次来自 `node:module` 的 `createRequire(parentURL)`，将依赖解析锚定到调用方包根目录而非 `@game-agent/lazy-require`。在返回的闭包中，先执行 `value = require(specifier) as T`，随后才将 `loaded` 置为 `true`，确保模块未找到或初始化抛错时不标记已加载，从而保留重试能力。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `createLazyRequire` 延迟加载辅助函数 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/win32-process`](../../subprocess/win32-process/README.zh.md) — 按需加载平台原生绑定的典型消费方。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/lazy-require` 仅延迟加载 Node.js 模块，不涉及任何面向模型的提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/lazy-require` 不产生任何提示词内容或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于 Node.js `createRequire` 的运行时语义：

- **仅支持 Node.js 与 CommonJS 兼容目标**：同步调用 `node:module` 的 `createRequire`，无法在浏览器运行，也不支持需要顶层 `await` 求值的纯 ESM 包。
- **不支持自动卸载或重载**：一旦加载成功，解析结果会在进程生命周期内与 Node 的 `require.cache` 一并保持缓存。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
