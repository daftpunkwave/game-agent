---
description: "授权 seam（ctx.authorization）：插件托管的交互式凭证获取流程，提供单键互斥锁、中立的通知/提问通道以及提交校验。"
kind: "package-reference"
---

# @game-agent/authorization

[English](README.md) | 中文

## 概述

`@game-agent/authorization` 提供 `ctx.authorization`（`AuthorizationService`），用于处理无法仅靠静态配置获取、必须与用户交互（打开网页、粘贴验证码、选择账号）的凭证流程。插件按 `CredentialKey` 注册授权流程并向发起 `begin()` 的界面发送通知或提问，本 seam 负责强制单键并发互斥并在流程结束后校验其确实向 `ctx.credentials` 提交了记录。当你需要实现 OAuth/设备码登录或构建承载授权交互的界面时选用本包。本包依赖 `@game-agent/credentials`，自身不承担密钥存储或具体协议实现。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

提供方插件向 `ctx.authorization` 注册 `AuthorizationFlow`，界面或无头调用方则携带 `AuthorizationInteraction` 实例调用 `begin()` 发起一次授权尝试。

### 何时选用

每当凭证无法由配置静态提供、需要向人工发送通知或提问（`text`、`secret` 或 `select`）时，选用 `@game-agent/authorization`。浏览器或客户端代码请导入 `@game-agent/authorization/types` 读取 `AuthorizationEntry`、`AuthorizationNotice` 与 `AuthorizationSettlement`，避免引入 kernel `Context` 扩展。像 [`@game-agent/headless`](../../bundle/headless/README.zh.md) 这类无交互界面的 profile 会主动禁用本插件。

### 最小配置

在 profile 补丁中将 `@game-agent/authorization` 与某个 `credentials` 提供方一同挂载（本插件无配置字段）：

```yaml
- id: credentials
  name: '@game-agent/credentials-local'
- id: authorization
  name: '@game-agent/authorization'
```

插件可在自身 fiber 内调用 `ctx.authorization.registerFlow(flow)` 注册流程；`AuthorizationService` 契约见 [`src/index.ts`](src/index.ts)，跨端安全的提问、通知与结算类型见 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明流程注册、并发互斥、取消语义与提交校验；调用用法见 [使用本包](#use-this-package)。

### 设计概念

`AuthorizationService` 声明注入 `['credentials']`，负责流程注册表、按 `CredentialKey` 互斥与状态结算，而将具体认证协议完全留给插件的 `AuthorizationFlow`。`registerFlow(flow)` 将注册与 `ctx.effect()` 绑定，当所属插件卸载时自动注销流程并调用 `cancel(flow.key)`。在 `begin(request)` 执行期间，服务会占用对应键的 `running` 槽位，将 `request.signal` 与 `cancel(key)` 桥接至内部 `AbortController`（一旦 `session.commit()` 进入 `ctx.credentials.modifyRecord()`，取消信号将等待提交完成），同时监听 `credentials/record-updated` 确认本次尝试确实提交了记录（否则抛出 `NOT_COMMITTED`）。用户通过 `AuthorizationDeclinedError`（错误码 `DECLINED`）拒绝提问或调用方主动撤回信号均结算为 `cancelled`；槽位释放后，`authorization/settled` 事件以异常隔离方式广播给所有观察者。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `AuthorizationService`、`AuthorizationError`、`AuthorizationDeclinedError` 与流程/会话契约 |
| [`src/types.ts`](src/types.ts) | 客户端安全的 `AuthorizationMethod`、`AuthorizationNotice`、`AuthorizationPrompt`、`AuthorizationOutcome` 与 `AuthorizationEntry` 类型 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/credentials`](../credentials/README.zh.md) — 必需的 `ctx.credentials` seam，用于持久化授权提交的 `CredentialRecord`。
- [`@game-agent/credentials-local`](../credentials-local/README.zh.md) — 持久化 `grant` 与 `api-key` 记录的本地文件提供方。
- [`@game-agent/base`](../../bundle/base/README.zh.md) — 在标准组合中默认挂载 `authorization`，而在 `headless` 中禁用。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `@game-agent/authorization` 在模型上下文与工具执行之外协调人工凭证提问与记录提交。

#### KV Cache 影响

无；授权通知、交互提问及 `authorization/settled` 事件均不会进入模型提示词、工具 schema 或消息历史。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

`AuthorizationService` 当前实施以下运行时边界：

- 单键单流程与单次运行：`registerFlow()` 对重复注册同一个 `CredentialKey` 抛出 `DUPLICATE_FLOW`；当该键已有授权在进行时，并发调用 `begin()` 会立即抛出 `ALREADY_IN_FLIGHT`。
- 未响应取消信号的流程会转为孤立运行：一旦外部撤回信号或调用 `cancel()`，`begin()` 会立即返回 `cancelled` 并释放键槽，而忽略 `session.signal` 的流程将在后台继续孤立执行至结束。
- 强制提交校验：若流程 `run()` 正常返回却未在本次尝试内触发 `credentials/record-updated`（或将记录删除而非写入），服务将抛出 `NOT_COMMITTED`。
- 提交窗口不可中断：一旦 `session.commit()` 进入 `ctx.credentials` 写入阶段，`cancel()` 与取消信号不再强行中止流程，而是等待写操作完成。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
