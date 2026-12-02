---
description: "ctx.web 的匿名 HTTP(S) 抓取提供方：在字节、字符、重定向与时间上限内抓取单个页面，并解码 HTML 或文本正文。"
kind: "package-reference"
---

# `@game-agent/web-fetch-http`

[English](README.md) | 中文

## 概述

`@game-agent/web-fetch-http` 以 id `http` 向 `ctx.web` 注册一个匿名 HTTP(S) 抓取提供方。它通过进程级 HTTP 分发器发送一次 GET，因此会应用已安装的代理策略；只跟随同源重定向，并在字节、字符与时间上限内返回解码后的 HTML 或文本。其他协议或带凭据的 URL 在发出请求前就被拒绝。把它作为默认的 `web_fetch` 后端；它不发送 cookie 或凭据，不执行 JavaScript，也不按地址限制目标。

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

在 `@game-agent/web` 之后挂载本提供方，并在 `web` 行上用 `fetchProvider: http` 选中它。

### 适用场景

公网或内网页面无需登录即可抓取时，选用 `@game-agent/web-fetch-http`。它对私有、回环与链路本地地址的处理与公网地址相同，因此必须让 agent 远离内部主机的部署，应关闭 `web_fetch` 或让流量经过有过滤能力的代理。

### 最小配置

```yaml
- id: web-fetch-http
  name: '@game-agent/web-fetch-http'
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `maxResponseBytes` | `number` | `5000000` | 读取的响应正文字节数；声明的 `Content-Length` 更大时失败，实际流更长时截断 |
| `maxBodyChars` | `number` | `100000` | 保留的解码后正文字符数 |
| `timeoutMs` | `number` | `30000` | 默认抓取超时，不超过 Node.js 定时器上限 |
| `maxRedirects` | `number` | `5` | 跟随的同源重定向次数；`0` 表示不跟随 |
| `userAgent` | `string` | `game-agent/0.0.1 (+https://github.com/daftpunkwave/game-agent)` | 每个请求的 `User-Agent` 请求头 |

[`src/index.ts`](src/index.ts) 定义了 `Config`，并在加载时校验每个上限。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明一次抓取的过程；配置见[使用本包](#use-this-package)。

### 设计概念

`apply()` 校验各项上限并注册一个 `HttpFetchProvider`。一次抓取先用 `validateFetchUrl()` 检查 URL：长度、只允许 `http:` 或 `https:`、不带用户名或密码。随后用 `undici` 以 `redirect: 'manual'` 请求页面，只有协议、主机与端口都不变时才跟随重定向，跨源重定向以 `WEB_REDIRECT_BLOCKED` 失败。声明的 `Content-Length` 超过 `maxResponseBytes` 时以 `WEB_FETCH_TOO_LARGE` 失败；否则最多读取这么多字节，按 `Content-Type` 判定为 HTML 或文本，按声明的字符集解码，并截断到 `maxBodyChars`；其他内容类型以 `WEB_UNSUPPORTED_CONTENT_TYPE` 失败。网络故障映射为 `WEB_FETCH_*` 错误码。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、`Config`、上限校验与注册 |
| [`src/provider.ts`](src/provider.ts) | `HttpFetchProvider`：请求、重定向、正文读取与解码 |
| [`src/policy.ts`](src/policy.ts) | URL 校验、同源判断、内容类型分类与字符集解析 |
| [`src/transport-failure.ts`](src/transport-failure.ts) | 网络与中止错误到 `WebError` 错误码的映射 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/web/`](../README.zh.md) — 网页注册表、抓取提供方与工具的分组概览。
- [`@game-agent/web`](../web/README.zh.md) — 选择本提供方的注册表。
- [`@game-agent/tool-web`](../tool-web/README.zh.md) — 把抓取到的正文渲染给模型的 `web_fetch` 工具。
- [`@game-agent/http-proxy`](../../util/http-proxy/README.zh.md) — 进程级分发器所应用的代理策略。

-----

<a id="model-experience"></a>
## 模型体验

间接影响：通过 [`@game-agent/tool-web`](../tool-web/README.zh.md)，它把本提供方的结果渲染为 `web_fetch` 工具输出。

#### KV Cache 影响

提供方不增加提示词文本或工具；进入对话的只有它产生的 `web_fetch` 结果。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下为对照 [`src/policy.ts`](src/policy.ts) 与 [`src/provider.ts`](src/provider.ts) 核实的当前行为：

- 不按地址限制目标；私有、回环与链路本地主机与公网主机一样会被抓取。
- 需要 JavaScript 或登录的页面只返回未渲染的 HTML，PDF 及其他二进制类型会被拒绝。
- 跨源重定向会被拒绝而不跟随，模型需要另发一次调用抓取新的源。
- 声明的 `Content-Length` 超过 `maxResponseBytes` 的响应直接失败，不返回部分正文；未声明长度的更长正文和超过 `maxBodyChars` 的文本会被截断。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
