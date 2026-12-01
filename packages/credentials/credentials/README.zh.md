---
description: "抽象凭证 seam（ctx.credentials）：符号化 CredentialRef 引用、插件隔离的 CredentialKey 记录、API Key 语法校验与变更事件。"
kind: "package-reference"
---

# @game-agent/credentials

[English](README.md) | 中文

## 概述

`@game-agent/credentials` 定义 `ctx.credentials` 服务 seam，使配置文件只保留环境变量引用（`CredentialRef`）或插件归属的记录地址（`CredentialKey`），而不保存明文密钥。消费方在每次操作时通过 `resolveCredentialRef` 或 `ctx.credentials` 解析密钥，配置界面则仅读取带掩码的启用状态而无法获取完整密钥。编写需要读取凭证的插件或实现存储后端时选用本包，并在运行时组合中挂载 `@game-agent/credentials-local` 等具体提供方。提供方外部的进程环境变量变化无法被观测，也不会触发变更事件。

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

插件依赖 `@game-agent/credentials` 构造带品牌类型标记的键名、按次解析引用、在组装 HTTP 请求头前校验 API Key 格式，以及读写或轮换自身名下的凭证记录。

### 何时选用

凡是插件需要解析凭证或实现凭证存储后端时，都应依赖 `@game-agent/credentials`；浏览器或客户端代码请导入 `@game-agent/credentials/types`，以避免将 kernel（插件内核）`Context` 扩展带入客户端产物。如需人机交互式 OAuth 或登录授权，请配合 [`@game-agent/authorization`](../authorization/README.zh.md)；如需本地文件持久化，请挂载 [`@game-agent/credentials-local`](../credentials-local/README.zh.md)。

### 最小配置

本包导出抽象基类 `CredentialProvider` 与辅助函数，不包含独立插件 `Config` schema；消费方插件通过 `resolveCredentialRef(ctx, ref)` 或注入 `credentials` 解析引用：

```ts
import { credentialRef, resolveCredentialRef, normalizeApiKey } from '@game-agent/credentials'
import type { Context } from '@game-agent/kernel'

const ref = credentialRef('MODEL_API_KEY')
const raw = await resolveCredentialRef(ctx, ref)
if (raw !== undefined) {
  const checked = normalizeApiKey(raw)
  if (!checked.ok) throw new Error(`Invalid API key: ${checked.reason}`)
}
```

完整 `CredentialProvider` 接口定义见 [`src/index.ts`](src/index.ts)，客户端安全类型与 kernel 事件见 [`src/types.ts`](src/types.ts)，HTTP 请求头安全 Key 校验见 [`src/api-key.ts`](src/api-key.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明 `@game-agent/credentials` 如何隔离两套键空间并收敛监听异常；公开使用约定见 [使用本包](#use-this-package)。

### 设计概念

本 seam 借助 [`@game-agent/brand`](../../util/brand/README.zh.md) 强制划分两套语法互不重叠的键空间：`CredentialRef` 匹配 POSIX 标识符（`/^[A-Za-z_][A-Za-z0-9_]*$/`）用于多层引用解析，而 `CredentialKey` 采用 `<scope>/<id>`（每段匹配 `/^[a-z][a-z0-9-]*$/`）按归属插件隔离 `api-key` 与不透明 `grant` 记录，从语法上杜绝冲突。当上下文中挂载了 `ctx.credentials` 时，`resolveCredentialRef` 与 `credentialRefConfigured` 以该服务为唯一真源，即便未配置也不再回退；仅在未挂载凭证服务的组合（如无持久存储的单次无头运行）中回退至 `@game-agent/launch-environment`。已提交的写入会分发 `credentials/reference-updated` 或 `credentials/record-updated` 事件，并对同步/异步监听器异常做日志收敛，避免观察者故障掩盖成功写入。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `CredentialProvider` 服务定义、`resolveCredentialRef`、`credentialRefConfigured` 与键品牌辅助函数 |
| [`src/types.ts`](src/types.ts) | 客户端安全的 `CredentialRef`、`CredentialKey`、`CredentialRecord`、`CredentialInfo` 与 kernel `Events` 声明 |
| [`src/api-key.ts`](src/api-key.ts) | `normalizeApiKey` 可打印非空格 ASCII 校验器（`/^[\x21-\x7E]+$/`） |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/credentials-local`](../credentials-local/README.zh.md) — 实现 `CredentialProvider` 的本地 YAML 与环境变量提供方。
- [`@game-agent/authorization`](../authorization/README.zh.md) — 通过人工交互提交 `CredentialRecord` 的授权流程 seam。
- [`@game-agent/messages-auth`](../../llm/messages-auth/README.zh.md) — 按每次 LLM（大语言模型）请求解析凭证引用的认证消费方。
- [`@game-agent/launch-environment`](../../util/launch-environment/README.zh.md) — 捕获启动期进程环境变量与 `.env` 文件的回退层。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `@game-agent/credentials` 仅定义抽象密钥引用与记录存储 seam，其密钥值不会进入提示词或模型可见 schema。

#### KV Cache 影响

无；解析凭证引用、校验 API Key 或触发凭证变更事件均不会修改系统提示词、工具 schema 或消息前缀。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

本包仅定义抽象服务契约，实际存储与生命周期由具体提供方实现：

- 单独引入 `@game-agent/credentials` 不包含存储实现，运行时组合必须同时挂载 [`@game-agent/credentials-local`](../credentials-local/README.zh.md) 等具体提供方。
- `CredentialProvider` 提供 `listRecords()` 以枚举 `<scope>/<id>` 记录，但刻意不提供 `CredentialRef` 枚举接口，配置界面须依据 settings schema 获知可用引用名。
- 挂载提供方之外的进程环境变量变更不可观测，且绝不会触发 `credentials/reference-updated` 事件。
- `GrantRecord.payload` 对本 seam 保持不透明：提供方仅保证其经 JSON 往返不变形，负载 schema 校验由归属插件自行负责。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
