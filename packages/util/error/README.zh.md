---
description: "零依赖的 GameAgentError 基类，携带稳定的机器可路由 code、自动派生构造器 name 与标准 ErrorOptions 原因链。"
kind: "package-library"
---

# @game-agent/error

[English](README.md) | 中文

## 概述

`@game-agent/error` 定义了贯穿 **game-agent** 的零依赖运行时错误基类 `GameAgentError`。每个实例都携带稳定的机器可路由 `code`（与人类可读的 `message` 分离），自动将 `name` 设为 `new.target.name`，并支持基于 `ErrorOptions` 的 `cause` 链式传递。继承 `GameAgentError` 可让网关（gateway）、工具执行器（executor）、子进程运行器与回放（replay）直接按错误码归类失败，无需解析报错文本。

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

当定义领域或传输错误时（由 `@game-agent/atomic-write`、`@game-agent/behavior-tree`、`@game-agent/fleet`、`@game-agent/intent-ledger`、`@game-agent/llm`、`@game-agent/subprocess`、`@game-agent/transport-mcp` 与 CLI（命令行界面）等包消费），继承 `GameAgentError` 使调用方能够依据 `error.code` 而非错误消息文本进行路由。本包为纯错误基类库，不提供 kernel（插件内核）插件接口。

### 入口点

继承 `GameAgentError` 或直接传入 `(message, code, options?)` 实例化。精确签名见 [`src/index.ts`](src/index.ts)。

```ts
import { GameAgentError } from '@game-agent/error'

export class AdapterMissingError extends GameAgentError {
  constructor(adapterName: string, cause?: unknown) {
    super(`Missing adapter: ${adapterName}`, 'NO_ADAPTER', { cause })
  }
}
```

`new AdapterMissingError('mcp')` 会自动设置 `error.name === 'AdapterMissingError'`、`error.code === 'NO_ADAPTER'`，并通过标准 `Error` 原因链保留可选的 `error.cause`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明 `GameAgentError` 的字段初始化逻辑；公共约定见[使用本包](#use-this-package)。

### 设计概念

`GameAgentError` 继承内置 `Error`，将 `message` 与可选 `ErrorOptions` 传给 `super(message, options)`，绑定 `readonly code: string`，并赋值为 `this.name = new.target.name`，使所有子类无需重复编写 `this.name = ...` 样板代码即可自动获得自身构造器名称。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `GameAgentError` 错误基类 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/atomic-write`](../atomic-write/README.zh.md) — 继承 `GameAgentError` 实现 `FileLockError` 的典型消费方。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/error` 提供零依赖的 `Error` 基类，不涉及任何面向模型的提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/error` 不产生任何提示词内容或工具 schema。

<a id="dev-note"></a>
## 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
