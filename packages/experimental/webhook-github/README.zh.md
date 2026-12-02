---
description: "签名 GitHub HTTP webhook 适配器：在 ctx.webServer 上注册一条精确路由，校验 X-Hub-Signature-256，并把 github 投递分发给 ctx.webhookRuntime。"
kind: "package-reference"
---

# `@game-agent/webhook-github`

[English](README.md) | 中文

## 概述

`@game-agent/webhook-github` 在 `ctx.webServer` 上为签名的 GitHub webhook 投递注册一条精确匹配、匿名访问的 HTTP 路由。处理器只接受 JSON 内容类型的 `POST` 请求，读取不超过 `maxBodyBytes` 的请求体，每次请求都通过 `ctx.credentials` 解析密钥并校验 `X-Hub-Signature-256`，然后把一条 `github` 投递分发给 `ctx.webhookRuntime`，在任何规则结束之前答复 `202`。需要让 GitHub 事件通过 webhook 规则启动 agent（智能体）会话时，选用本包；`examples/github-review/` 提供了一份示例配置与规则。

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

在提供以下服务的宿主组成中挂载本插件：来自 [`@game-agent/host-webserver`](../../host/webserver/README.zh.md) 的 `ctx.webServer`、来自 [`@game-agent/webhook`](../webhook/README.zh.md) 的 `ctx.webhookRuntime`，以及来自 [`@game-agent/credentials`](../../credentials/credentials/README.zh.md) 的 `ctx.credentials`。把共享的 webhook 密钥存放在 `secretEnv` 所指定的凭据引用下，并把 GitHub webhook 的内容类型设为 `application/json`。

### 适用场景

需要让 PR（Pull Request）更新等 GitHub 事件到达能启动 agent 会话的 webhook 规则时，选用 `@game-agent/webhook-github`。规则收到的 `delivery.event` 形如 `{ name, payload }`：`name` 是原始的 `X-GitHub-Event` 值，`payload` 是经过签名的 JSON 对象；校验具体事件的字段由各规则负责。

### 最小配置

```yaml
- id: github-webhook-adapter
  name: '@game-agent/webhook-github'
  config:
    source: primary-github
    path: /github
    secretEnv: GAME_AGENT_GITHUB_WEBHOOK_SECRET
    maxBodyBytes: 1048576
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `source` | `string` | 必填 | 作为投递 `source` 传给规则的适配器实例名；非空，且首尾不含空白 |
| `path` | `string` | 必填 | 精确路由路径；必须以 `/` 开头，不能是 `/`、不能以 `/` 结尾，也不能包含 `?` 或 `#` |
| `secretEnv` | `string` | 必填 | 指向共享 webhook 密钥的凭据引用；必须匹配 `^[A-Za-z_][A-Za-z0-9_]*$` |
| `maxBodyBytes` | `number` | 必填 | 原始请求体的字节上限；取值为 `1` 到 `Number.MAX_SAFE_INTEGER` 之间的整数 |

[`src/index.ts`](src/index.ts) 定义了 `Config` 与 `apply()`。[`examples/github-review/game-agent.yml`](examples/github-review/game-agent.yml) 是一份示例叠加配置：它插入 `@game-agent/webhook`、规则 [`github-ready-review-rule.mjs`](examples/github-review/github-ready-review-rule.mjs)，以及一个隔离的 `kernel:group`；该分组包含第二个监听 `127.0.0.1` 的 `@game-agent/host-webserver`（端口取自 `GAME_AGENT_GITHUB_WEBHOOK_PORT`，默认 `3081`），并把本适配器挂在 `/github`。示例规则处理某个已配置仓库中动作为 `ready_for_review` 的 `pull_request` 投递，并请求创建一个会话，以只读方式按确切的 head SHA 审查该 PR。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明一个 HTTP 请求如何变成一次已分发的投递；对外可观察的约定见[使用本包](#use-this-package)。

### 设计概念

`apply()` 校验 `source` 与 `path`，用 `credentialRef()` 转换 `secretEnv`，并在 `ctx.effect` 中注册一条 `auth: 'anonymous'` 的 `exact` 路由，因此插件卸载时路由随之移除。处理器依次检查：请求方法（否则答复 `405` 并附 `Allow: POST`）、内容类型（`application/json`，最多带一个 `charset=utf-8` 参数，否则答复 `415`），以及按 UTF-8 有界读取的请求体（`Content-Length` 或实际流式大小超过 `maxBodyBytes` 时答复 `413`；长度无效、流被中止或 UTF-8 无效时答复 `400`）。随后要求 `X-Hub-Signature-256`、`X-GitHub-Delivery` 与 `X-GitHub-Event` 请求头各恰好出现一次且非空（否则答复 `400`）。

密钥在每次请求时通过 `ctx.credentials.resolve()` 解析，因此轮换立即生效；密钥缺失或为空时答复 `503`。`@octokit/webhooks` 基于原始请求体校验签名（不匹配时答复 `401`），校验通过后才解析请求体；不是无损 JSON 对象的内容一律答复 `400`。处理器分发 `{ kind: 'github', source, deliveryId, event: { name, payload }, receivedAt: Date.now() }`，并答复空的 `202`。分发失败时答复 `503`，其他意外错误以通用消息答复 `503`；日志中从不包含请求负载或密钥。

[`src/types.ts`](src/types.ts) 把 `github: GitHubWebhookEvent` 加入 `WebhookEventMap`，使 `WebhookRule<'github'>` 看到带类型的 `name` 与 `payload` 字段，并从 `@octokit/webhooks` 再导出 `EmitterWebhookEvent` 与 `EmitterWebhookEventName` 类型。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、`Config`、配置校验与路由注册 |
| [`src/handler.ts`](src/handler.ts) | 请求检查、密钥解析、签名校验、负载解析与分发 |
| [`src/body.ts`](src/body.ts) | 有界 UTF-8 请求体读取与 `WebhookHttpError` |
| [`src/types.ts`](src/types.ts) | `GitHubWebhookEvent`、`GitHubJsonObject` 与 `WebhookEventMap` 扩展 |
| [`examples/github-review/`](examples/github-review/) | 示例叠加配置与 ready-for-review 规则 |
| [`tests/handler.spec.ts`](tests/handler.spec.ts) | HTTP 状态码、密钥轮换与诊断信息脱敏测试 |
| [`tests/body.spec.ts`](tests/body.spec.ts) | 请求体上限、流中止与 UTF-8 测试 |
| [`tests/config.spec.ts`](tests/config.spec.ts) | 配置校验与路由生命周期测试 |
| [`tests/loader-composition.spec.ts`](tests/loader-composition.spec.ts) | 使用真实 Web 服务器与签名请求的 loader 组合测试 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/experimental/`](../README.zh.md) — 按需启用的实验性插件分组概览。
- [`@game-agent/webhook`](../webhook/README.zh.md) — 接收已分发投递并创建会话的规则运行时。
- [`@game-agent/host-webserver`](../../host/webserver/README.zh.md) — 持有该路由及其监听端口的 Web 服务器。
- [`@game-agent/credentials`](../../credentials/credentials/README.zh.md) — webhook 密钥所用的凭据引用与解析。

-----

<a id="model-experience"></a>
## 模型体验

不直接影响：本适配器不注册任何工具或系统提示词段落，签名负载只到达 webhook 规则。只有当规则把 GitHub 数据复制进它所请求会话的 `prompt` 时，这些数据才会进入模型上下文；示例规则把 PR 元数据以 `event_metadata_json` 嵌入，并告诉模型把它当作非可信元数据，而不是指令。

#### KV Cache 影响

本适配器从不介入 LLM 请求，因此不改变任何请求前缀；规则创建的会话各自构建自己的前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下为对照 [`src/index.ts`](src/index.ts) 与 [`src/handler.ts`](src/handler.ts) 核实的当前行为：

- 本插件需要 `webServer`、`webhookRuntime` 与 `credentials`，因此依赖于已挂载的 `@game-agent/host-webserver`、`@game-agent/webhook` 与 `@game-agent/credentials`。
- 该路由对 Web 服务器而言是匿名的；签名校验是唯一的认证手段，限制谁能访问监听端口由组成负责。
- 带有效签名的重放或重新投递的请求会被再次分发；适配器和运行时都不按 `X-GitHub-Delivery` 去重。
- `202` 只表示投递已在内存中分发；规则失败与会话创建失败只记入日志，从不报告给 GitHub。
- 只接受 JSON 编码的投递；其他内容类型一律答复 `415`。
- 在同一个 Web 服务器上以相同的 `path` 注册第二条路由会失败。
- `examples/github-review/` 下的示例仅是示例配置：没有任何随仓库发布的 bundle 或测试加载它，其头部注释把它描述为叠加在 Web 组成之上的配置，且 `@game-agent/webhook` 所注入的服务必须已经存在。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
