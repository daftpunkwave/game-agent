---
description: "HTTP/HTTPS Web 服务核心插件（ctx.webServer），统一管理路由、升级连接、兜底席位、gzip 压缩与首页结构化注入。"
kind: "package-reference"
---

# @game-agent/host-webserver

[English](README.md) | 中文

## 概述

`@game-agent/host-webserver` 提供 `WebServer`（`ctx.webServer`），在同一端口上托管 HTTP 或 TLS HTTPS 服务，支持具名路由、资源路由、WebSocket 协议升级、可选 gzip 压缩、唯一兜底路由槽位以及面向不同 `Peer` 的首页结构化注入（`webserver/index-inject`、`renderIndexInjections`）。加载时严格校验监听 IP 字面量并拒绝通配符地址（`0.0.0.0`、`::`）以防意外全网暴露。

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

每当需要在 **game-agent** 中对外暴露 Web 路由、`/api` RPC 接口、WebSocket 数据流或静态 SPA 页面时，启用 `@game-agent/host-webserver`。插件应向 `ctx.webServer` 注册路由，而非私自创建 `node:http` 服务器。

### 最小配置

`@game-agent/host-webserver` 默认导出 `WebServer`，并在 [`src/index.ts`](src/index.ts) 中强制校验 `host` 与 `port` 配置：

```yaml
- id: webserver
  name: '@game-agent/host-webserver'
  config:
    host: 127.0.0.1
    port: 3080
    compression: none
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `host` | （必填） | 具体单个本地网卡 IPv4 或 IPv6 字面量（禁止未指定通配地址） |
| `port` | （必填） | 监听端口（设为 `0` 时由操作系统分配临时端口） |
| `tls` | `undefined` | 可选 HTTPS PEM `{ certFile, keyFile }` 证书链与未加密私钥路径 |
| `compression` | `'none'` | HTTP 响应压缩策略（`'none'` 或 `'gzip'`） |
| `compressionLevel` | `1` | Gzip DEFLATE 压缩等级（`0..9`） |
| `compressionThresholdBytes` | `1024` | 触发 gzip 压缩的已知最小响应字节阈值 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`WebServer` 在 `ctx.effect` 作用域内创建 `node:http`（或在绑定端口前预读验证证书后启动 `node:https`）监听器，插件卸载时自动关闭所有套接字。入站请求依次经由 `webserver/authorize`（bail 鉴权事件）、`webserver/request`/`webserver/upgrade`（waterfall 拦截链）、精确路由表（`register`、`registerUpgrade`）及唯一兜底席位（`registerFallback`）分发；首页 HTML 通过 `webserver/index-inject` 收集纯 JSON 行，由 `renderIndexInjections`（`injections.ts`）安全注入。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `WebServer`（`ctx.webServer`）、`Config` 地址/TLS 校验、路由与事件分发 |
| [`src/injections.ts`](src/injections.ts) | `IndexInjection` 结构契约与 `renderIndexInjections` 首页脚本序列化器 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`host/`](../README.zh.md) — Web 宿主服务包组概览。
- [`@game-agent/client-connection`](../../client/connection/README.zh.md) — 在 `webserver/request` 上挂载 `/api` RPC 桥接器。
- [`@game-agent/host-frontend-static`](../frontend-static/README.zh.md) — 占用 `registerFallback` 托管已编译前端资源。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/host-webserver` 仅负责 HTTP/HTTPS 网络监听、升级握手与首页静态注入，不干涉模型提示词与工具目录。

#### KV Cache 影响

本包从不介入 LLM 请求构建或历史消息存储，对 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

网络绑定与证书加载均遵循严格安全边界：

- 加载期即拒绝 `0.0.0.0`、`::` 及其映射形式的通配监听地址，必须显式绑定具体本地接口 IP。
- TLS 证书文件仅在启动阶段读取一次，替换证书必须重载插件而不能运行中热加载。
- 每个 `WebServer` 实例最多允许注册一个 `registerFallback` 兜底处理器。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
