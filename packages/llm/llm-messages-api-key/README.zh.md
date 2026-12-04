---
description: "为 Messages API 路由提供 API Key 鉴权与凭证门控模型发现，并将其挂载到 ctx.llm 的插件。"
kind: "package-reference"
---

# @game-agent/llm-messages-api-key

[English](README.md) | 中文

## 概述

`@game-agent/llm-messages-api-key` 向 `ctx.llm` 注册基于 API Key 鉴权的 Messages API 提供方路由（`inject = ['llm', 'messagesAuth']`）。它在 `@game-agent/llm-messages` 共享配置之上扩展了 `apiKeyEnv`（默认 `MODEL_API_KEY`），经由 `ctx.messagesAuth` 绑定出站请求密钥并支持凭证门控的模型发现。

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

在运行时 profile（例如 `@game-agent/base`）中需要将 `ctx.llm` 接入由 API Key 鉴权的 Anthropic Messages 兼容端点时，选用 `@game-agent/llm-messages-api-key`。

### 最小配置

`@game-agent/llm-messages-api-key` 在 [`src/config.ts`](src/config.ts) 中合并 `messagesConfigFields` 与 `apiKeyEnv`（默认 `'MODEL_API_KEY'`）；`baseURL` 可直接配置或从 `$MODEL_BASE_URL` 读取：

```yaml
- id: llm-messages
  name: '@game-agent/llm-messages-api-key'
  config:
    baseURL: https://api.anthropic.com
    apiKeyEnv: MODEL_API_KEY
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `apiKeyEnv` | `'MODEL_API_KEY'` | 由 `ctx.messagesAuth` 每次请求时动态解析的凭证或环境变量名 |
| `allowUnconfigured` | `false` | 允许在配置端点之前提供设置表单，配置端点后再向运行时注册路由 |
| `baseURL` | `$MODEL_BASE_URL` | Messages 服务端点 URL（配置项与环境变量二者必须至少提供其一） |
| `models` / `thinking` / `retryPolicy` | 继承 `@game-agent/llm-messages` | 请求限额、图片上传、目录列表与重试策略等完整继承配置 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`apply(ctx, config)` 结合启动环境解析 `plainOptions(config)` 并立即校验配置完整性，通过 `ctx.messagesAuth` 按路由绑定认证头（避免将明文密钥写入 profile 配置快照），随后调用 `registerMessagesProvider`（`@game-agent/llm-messages`）完成 `ctx.llm` 注册。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件 `apply`（`name = 'llm-messages-api-key'`）、依赖注入与路由挂载 |
| [`src/config.ts`](src/config.ts) | 在 `@game-agent/llm-messages` 配置上扩展易变字段 `apiKeyEnv` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`llm/`](../README.zh.md) — 模型适配器与计量包组概览。
- [`@game-agent/llm-messages`](../llm-messages/README.zh.md) — 底层 Messages 协议序列化、SSE 解析与图片预算管理。
- [`@game-agent/messages-auth`](../messages-auth/README.zh.md) — 负责密钥与请求头绑定的认证服务。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响；仅负责为经由 `@game-agent/llm-messages` 注册到 `ctx.llm` 的路由提供鉴权与接入，所有提示词与视觉 token 控制仍归 `@game-agent/llm-messages`。

#### KV Cache 影响

本插件只提供 HTTP 认证头与端点绑定，KV Cache 行为与 `@game-agent/llm-messages` 完全一致。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

路由挂载与请求鉴权依赖外部凭据组合：

- 若 `ctx.credentials` 与 `apiKeyEnv` 指定的环境变量均无有效密钥，模型请求会以 `INVALID_CREDENTIAL_CODE` 失败。
- 必须在同一内核树中同时挂载 `ctx.llm` 与 `ctx.messagesAuth`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
