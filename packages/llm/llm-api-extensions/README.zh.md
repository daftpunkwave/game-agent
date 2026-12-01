---
description: "面向提供方 LLM 请求的附加顶层字段注册表（ctx.llmApiExtensions），支持独立插件扩展与确认提交事务。"
kind: "package-reference"
---

# @game-agent/llm-api-extensions

[English](README.md) | 中文

## 概述

`@game-agent/llm-api-extensions` 提供 `LlmApiExtensionRegistry`（`ctx.llmApiExtensions`），允许各功能插件在不修改底层适配器序列化代码的前提下，向官方提供方请求体中注入独立的顶层 JSON 字段（`LlmApiExtensionMap`、`LlmApiJson`）。适配器在每次请求准备阶段收集扩展并校验键冲突，在 HTTP 请求受理后统一提交确认。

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

### 何时选择

当业务插件需要通过 [`@game-agent/llm-messages`](../llm-messages/README.zh.md)（或其他兼容适配器）透传特定提供方的顶层请求字段，同时不希望将厂商协议细节耦合进基础适配器时，选用 `@game-agent/llm-api-extensions`。

### 最小配置

`@game-agent/llm-api-extensions` 默认导出 `LlmApiExtensionRegistry`（`ctx.llmApiExtensions`），无需插件配置字段（`config: {}`）：

```ts
import LlmApiExtensionRegistry from '@game-agent/llm-api-extensions'

ctx.plugin(LlmApiExtensionRegistry)
```

`prepare()` 与注册接口见 [`src/index.ts`](src/index.ts)，纯类型协议见 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

扩展提供方通过 `LlmApiExtensionMap` 声明各自拥有的顶层请求键，并绑定在 `ctx.effect` 生命周期内以便卸载时干净退出。在 `@game-agent/llm-messages` 的 `prepareRequestExtensions` 阶段，适配器一次性准备全部 `PreparedLlmApiExtensions`，拦截跨插件重名冲突，并仅在 HTTP 请求受理后调用提交回调。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `LlmApiExtensionRegistry`（`ctx.llmApiExtensions`）扩展注册与事务准备 |
| [`src/types.ts`](src/types.ts) | `LlmApiJson`、`LlmApiExtensionMap`、`LlmApiExtensionProvider` 与 `PreparedLlmApiExtensions`（`./types`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`llm/`](../README.zh.md) — LLM 服务与适配器包组概览。
- [`@game-agent/llm-messages`](../llm-messages/README.zh.md) — 在 Messages API 序列化阶段准备并提交请求扩展。
- [`@game-agent/llm`](../llm/README.zh.md) — 提供方中立的 `LlmRuntime` 流式核心合约。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响；已注册扩展可向提供方 HTTP 请求载荷注入顶层参数，并经由 `@game-agent/llm-messages` 送达模型服务，注册表自身不增加任何提示词或工具。

#### KV Cache 影响

本包只转发插件声明的静态/逐次顶层 JSON 字段，是否影响 KV Cache 取决于具体扩展插件输出的字段语义。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

扩展机制遵循单所有权键与纯 JSON 值约束：

- 扩展值严格受限于无损 JSON（`LlmApiJson`），多个插件注册同一顶层键会被拒绝。
- 仅当目标模型适配器主动接入 `ctx.llmApiExtensions` 时扩展才会生效。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
