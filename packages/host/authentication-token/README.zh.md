---
description: "面向 Web 宿主的默认所有者令牌认证、HMAC 会话 Cookie 交换与入口 URL 注册插件。"
kind: "package-reference"
---

# @game-agent/host-authentication-token

[English](README.md) | 中文

## 概述

`@game-agent/host-authentication-token` 为 **game-agent** Web 宿主提供默认的所有者身份认证实现。通过注入 `['connection', 'connection.authentication', 'credentials']`，它在 `ctx.credentials` 中持久化签名密钥、将启动令牌交换为经 HMAC 签名的 HTTP 会话 Cookie、把 `/api` 请求鉴权为所有者 `Peer` 主体，并在 `webserver/entry-url` 中贡献可直接访问的入口 URL。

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

在本地或单所有者 Web 部署中需要开箱即用的启动令牌登录与持久化 Cookie 会话时，启用 `@game-agent/host-authentication-token`。若接入外部单点登录（SSO）或多租户身份体系，则替换为自定义的 `connection.authentication` 提供方。

### 最小配置

`@game-agent/host-authentication-token` 在 [`src/index.ts`](src/index.ts) 中导出 `name`、`inject`、`Config` 与 `apply`：

```yaml
- id: host-authentication-token
  name: '@game-agent/host-authentication-token'
  config:
    cookieMaxAgeDays: 30
    label: game-agent web
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `cookieMaxAgeDays` | `30` | 浏览器会话 Cookie 的绝对有效期天数（正整数） |
| `label` | `game-agent` | 贡献给 `webserver/entry-url` 的访问地址的输出前缀；401 拒绝信息会把它说成打印该地址的程序。套件设为 `game-agent <配置名>` |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`BrowserAuth.create`（`browser-auth.ts`）经由 `ctx.credentials`（`@game-agent/credentials`）读取或生成签名密钥，使用 `randomBytes` 构造启动令牌，结合 `timingSafeEqual` 与 HMAC（`node:crypto`）以常量时间比对验证 Cookie 与令牌，并通过 `ctx.connection` 创建所有者 `Peer` 实例；同时依据活跃 `webServer` 是否启用 TLS 自动设置 Cookie 的 `Secure` 属性。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件 `apply`（`name = 'host-authentication-token'`）、`Config` 与认证器注册 |
| [`src/browser-auth.ts`](src/browser-auth.ts) | `BrowserAuth` 密钥持久化、启动令牌交换与 HMAC Cookie 校验 |
| [`src/types.ts`](src/types.ts) | `ConnectionIndexRequest`、`ConnectionIndexResponse` 与交互元数据类型 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`host/`](../README.zh.md) — Web 宿主插件组概览。
- [`@game-agent/client-connection`](../../client/connection/README.zh.md) — 消费 `connection.authentication` 的 RPC 传输层。
- [`@game-agent/credentials`](../../credentials/credentials/README.zh.md) — 托管签名密钥的凭证存储接口。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/host-authentication-token` 仅处理 HTTP 启动令牌与浏览器 Cookie，不接触模型提示词或工具目录。

#### KV Cache 影响

本包不介入 LLM 消息与工具定义，对 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

认证设计主要面向本地或单所有者浏览器会话：

- 通过 `ctx.credentials` 签发单一所有者级别的 `Peer` 身份，不提供多用户租户管理。
- 运行时需同时组合 `ctx.connection`、`ctx['connection.authentication']` 与 `ctx.credentials`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
