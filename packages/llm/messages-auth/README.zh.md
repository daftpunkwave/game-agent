---
description: "模型提供方请求鉴权服务（ctx.messagesAuth），将 API 密钥与计费凭据安全绑定到对应部署路由请求头。"
kind: "package-reference"
---

# @game-agent/messages-auth

[English](README.md) | 中文

## 概述

`@game-agent/messages-auth` 提供 `MessagesAuth` 服务（`ctx.messagesAuth`），用于将模型服务商 API 密钥与计费凭据绑定到对应的模型部署路由请求头上，同时严防密钥流入日志或远程 RPC 边界。路由插件声明接受的凭据类型（`routeKind`）、枚举可用候选项（`candidates`），并按目标端点安全签发 HTTP 鉴权头（`authorize`）。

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

当运行时挂载需要通过 `@game-agent/credentials` 或 `@game-agent/launch-environment` 解析密钥的 Messages API 路由（如 `@game-agent/llm-messages-api-key`）时，选用 `@game-agent/messages-auth`。

### 最小配置

`@game-agent/messages-auth` 默认导出 `MessagesAuth`（`ctx.messagesAuth`），无需任何配置字段（`config: {}`）：

```ts
import MessagesAuth from '@game-agent/messages-auth'

ctx.plugin(MessagesAuth)
```

`routeKind`、`candidates`、`authorize` 与 `MessagesAuthError` 见 [`src/index.ts`](src/index.ts)，仅限宿主机使用的绑定类型（`./types`）见 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

将凭据选择、目的地绑定与 HTTP 传输序列化拆分后，不同路由可以统一读取环境变量或安全凭证库中的密钥；同时 `./types` 明确约束含明文密钥的 `MessagesAuthorization` 仅限宿主内存流转，不得跨 Remote 边界或进入遥测记录。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `MessagesAuth`（`ctx.messagesAuth`）、`MessagesAuthError`、`routeKind`/`candidates`/`authorize` |
| [`src/types.ts`](src/types.ts) | 仅限宿主的凭据种类、目标端点绑定与请求头授权类型（`./types`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`llm/`](../README.zh.md) — LLM 适配器与认证包组概览。
- [`@game-agent/llm-messages-api-key`](../llm-messages-api-key/README.zh.md) — 消费 `ctx.messagesAuth` 的 Messages API 密钥插件。
- [`@game-agent/credentials`](../../credentials/credentials/README.zh.md) — 底层密钥持久化与读取接口。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/messages-auth` 仅在宿主机侧构造出站 HTTP 鉴权头，不接触任何模型提示词或工具。

#### KV Cache 影响

本包只处理 HTTP 认证头，对模型提示词前缀与 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

凭据解析受限于宿主隔离策略与组合依赖：

- `MessagesAuthorization` 携带明文密钥头，严禁跨 Remote 边界透传或写入普通日志。
- 解析持久化密钥或环境覆盖时依赖宿主挂载对应的 `@game-agent/credentials` 与 `@game-agent/launch-environment` 能力。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
