---
description: "即发即弃的 webhook 规则运行时（ctx.webhookRuntime）：把已认证的投递分发给受信任的规则，并按规则的请求创建以工作区为依托的会话。"
kind: "package-reference"
---

# `@game-agent/webhook`

[English](README.md) | 中文

## 概述

`@game-agent/webhook` 提供 `ctx.webhookRuntime`，一个面向已认证 webhook 投递的即发即弃规则运行时。受信任的代码按提供方类型注册规则；`dispatch()` 为投递生成快照，启动所有匹配的规则，并在任何规则结束之前返回。规则返回 `null` 或一个会话请求，运行时随后在某个工作区中创建根会话，挂载所请求的 agent（智能体）预设，应用权限预设与标题，并发送提示词。它不保存执行记录，也不做重试或去重。需要在 `@game-agent/webhook-github` 这类 HTTP 适配器之下放置一个与提供方无关的层时，选用本包。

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

在已提供 `ctx.agents`、`ctx.agentDefaultModel`、`ctx.agentPresets`、`ctx.permissionPresets`、`ctx.sessionTitle` 与 `ctx.workspaceRegistry` 的宿主组成中挂载本运行时。适配器注入 `webhookRuntime`，用已验证的投递调用 `dispatch()`；规则插件注入 `webhookRuntime` 并调用 `register()`。

### 适用场景

外部事件需要启动 agent 会话、且没有调用方等待结果时，选用 `@game-agent/webhook`。请搭配一个负责认证请求的适配器，例如 [`@game-agent/webhook-github`](../webhook-github/README.zh.md)，其[示例规则](../webhook-github/examples/github-review/github-ready-review-rule.mjs)展示了一次完整的注册。投递需要状态记录、重试、去重或完成结果时不要选用本包；运行时不具备其中任何一项。

### 最小配置

```yaml
- id: webhook-runtime
  name: '@game-agent/webhook'
```

本运行时不声明 `Config`。`register()` 接收一个 `WebhookRule`：

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | `WebhookRuleId` | 非空的规则 id；注册一个已注册的 id 会抛错 |
| `kind` | `string` | 规则接收的非空提供方类型，例如 `github` |
| `run(delivery, signal)` | 函数 | 返回一个 `WebhookSessionRequest`、表示不做处理的 `null`，或解析为二者之一的 promise；注册或运行时被释放时 `signal` 会中止 |

非 `null` 的结果必须是 `WebhookSessionRequest`：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `workspacePath` | `string` | 是 | 已存在的本地目录的绝对路径；运行时解析或创建其工作区 |
| `title` | `string` | 是 | 非空的会话标题 |
| `prompt` | `string` | 是 | 非空的初始文本提示词 |
| `agentPreset` | `string` | 是 | 挂载到新 agent 上的 agent 预设 |
| `permissionPreset` | `string` | 是 | 在提示词被接纳之前应用的权限预设 |
| `model` | `WebhookModelSelection` | 否 | `{ provider, model, maxTokens? }`；`maxTokens` 必须是正的安全整数；省略时使用当前默认选择，包括推理强度 |

[`src/types.ts`](src/types.ts) 定义了 `VerifiedWebhookDelivery`、`WebhookRule` 与 `WebhookSessionRequest`；[`src/brand.ts`](src/brand.ts) 定义了 `WebhookRuleId`、`WebhookSourceId` 与 `WebhookDeliveryId` 品牌类型及其构造函数。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明一次投递如何变成会话；对外可观察的约定见[使用本包](#use-this-package)。

### 设计概念

`WebhookRuntime` 是默认导出的 `Service`，注册为 `ctx.webhookRuntime`。`register()` 校验 `id`、`kind` 与 `run`，在 `ctx.effect` 中保存规则，并返回一个可等待的释放函数：它隐藏该规则、中止其 `AbortController`，并等待其正在进行的调用全部结束。卸载运行时会以同样方式释放所有注册，并拒绝之后的 `register()` 与 `dispatch()` 调用。

运行时正在关闭或投递格式不正确时，`dispatch()` 同步抛错：`kind`、`source` 与 `deliveryId` 必须是非空字符串，`receivedAt` 必须是非负的安全整数，整个投递必须是无损 JSON。它把同一份深度冻结的快照交给每个 `kind` 匹配的规则，并独立启动每次调用。规则或会话创建失败时，系统用 `ctx.logger.warn` 记录日志，注明提供方、来源、投递与规则；释放之后发生的失败以 debug 级别记录。同级规则不受影响，重复的投递会再次调用其规则。

[`src/session.ts`](src/session.ts) 在任何副作用之前校验整个请求，随后解析权限预设、解析 agent 预设并持有其预设作用域，再调用 `ctx.workspaceRegistry.create(workspacePath)`。它创建一个 agent：会话 id 为 `webhook-<UUID>`，`cwd` 为工作区路径，并在初始化阶段挂载 agent 预设；随后把会话关联到工作区，设置权限预设，通过 `ctx.sessionTitle` 重命名会话，并用 `agent.followup()` 排入提示词。agent 创建之后的失败会在会话已关联时解除关联并释放 agent；回滚失败只记录日志，不替换原始错误。提示词被接纳之前，系统响应取消；此后 agent 在运行时的上下文中按普通会话行为运行。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `WebhookRuntime` 服务：规则注册表、投递快照、分发与清理 |
| [`src/session.ts`](src/session.ts) | 请求校验，以及带回滚的工作区会话创建流程 |
| [`src/types.ts`](src/types.ts) | 投递、规则、会话请求与模型选择类型，`WebhookEventMap` 扩展点，以及 `webhook` 消息来源声明 |
| [`src/brand.ts`](src/brand.ts) | 带品牌的规则、来源与投递 id |
| [`tests/runtime.spec.ts`](tests/runtime.spec.ts) | 分发、隔离、注册、释放与重复投递测试 |
| [`tests/session.spec.ts`](tests/session.spec.ts) | 创建顺序、模型选择、校验、回滚与取消测试 |
| [`tests/loader-composition.spec.ts`](tests/loader-composition.spec.ts) | 带有 effect 作用域规则的 loader 组合测试 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/experimental/`](../README.zh.md) — 按需启用的实验性插件分组概览。
- [`@game-agent/webhook-github`](../webhook-github/README.zh.md) — 分发 `github` 投递的签名 GitHub HTTP 适配器。
- [`@game-agent/workspace`](../../workspace/workspace/README.zh.md) — `ctx.workspaceRegistry`，负责解析工作区并关联会话。
- [`@game-agent/agent-preset-registry`](../../preset/agent-preset-registry/README.zh.md) — `ctx.agentPresets`，负责解析并挂载所请求的 agent 预设。
- [`@game-agent/permission-presets`](../../interaction/permission-presets/README.zh.md) — `ctx.permissionPresets`，负责解析并应用所请求的权限预设。

-----

<a id="model-experience"></a>
## 模型体验

### webhook 创建的会话

#### 模型看到什么

本运行时不注册任何工具或系统提示词段落。它创建的会话是运行所请求 agent 预设的普通根会话，第一条用户消息就是规则的 `prompt` 文本。该消息携带一个 `webhook` 消息来源，包含提供方、来源、投递 id、规则 id、`form: 'notice'`，以及限制在 120 个字符以内的摘要 `<kind> webhook handled by <rule id>`。

#### Token 影响

被创建的会话承担提示词文本的开销，其长度由规则决定；其他会话不受影响。

#### KV Cache 影响

其他会话的请求前缀保持不变；每个被创建的会话从 agent 预设的组成开始构建自己的前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下为对照 [`src/index.ts`](src/index.ts) 与 [`src/session.ts`](src/session.ts) 核实的当前行为：

- 创建会话是唯一的内置动作。
- 运行时不保存执行记录，也没有重试、按投递 id 去重或完成事件；重复的投递会再创建一个会话，调用方无法得知会话是否已完成。
- 规则失败与会话创建失败只出现在日志中；此时适配器已经答复了其调用方。
- 规则是受信任的同进程代码；运行时不隔离 `run()`。
- `workspacePath` 必须是绝对路径；相对路径会让本次调用在任何副作用之前失败。
- 释放规则会中止并等待其正在进行的调用，但提示词已被接纳的会话会继续运行。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
