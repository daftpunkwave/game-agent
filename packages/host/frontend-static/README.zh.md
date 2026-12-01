---
description: "占据 ctx.webServer 兜底路由的静态 SPA 前端服务器，安全托管 index.html 与构建产物并校验路径穿越。"
kind: "package-reference"
---

# @game-agent/host-frontend-static

[English](README.md) | 中文

## 概述

`@game-agent/host-frontend-static` 占据 `ctx.webServer` 的兜底路由席位（`inject = ['webServer', 'connection']`），用于托管预先构建好的单页前端应用（`distIndex`）。它严格将请求路径限定在 `distIndex` 所在目录以内以防御目录穿越，调用 `webServer.renderIndex` 为已鉴权 `Peer` 注入启动数据，并对缺失资源返回 404。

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

当需要在 `ctx.webServer` 上随 `/api` 后端控制器一并托管已打包的静态前端页面时，选用 `@game-agent/host-frontend-static`。注意同一 `WebServer` 仅允许注册一个兜底处理器，不可与其他 fallback 插件共用。

### 最小配置

`@game-agent/host-frontend-static` 必须在 [`src/index.ts`](src/index.ts) 定义的 `Config` 中提供 `distIndex`：

```yaml
- id: frontend-static
  name: '@game-agent/host-frontend-static'
  config:
    distIndex: /path/to/dist/index.html
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `distIndex` | （必填） | 已构建 SPA `dist` 目录中 `index.html` 的绝对路径 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

插件 `apply` 根据 `config.distIndex` 计算根目录 `distRoot` 后向 `ctx.webServer.registerFallback` 注册兜底处理器。收到请求时先解码并规范化 URL 路径以拦截越界访问，命中真实静态文件则直接返回，命中前端入口壳页面时按当前 `Peer` 身份渲染返回经过注入处理的 `index.html`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件 `apply`（`name = 'frontend-static'`）、`Config` 校验、路径穿越防护与资源响应 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`host/`](../README.zh.md) — Web 宿主插件组概览。
- [`@game-agent/host-webserver`](../webserver/README.zh.md) — 提供 `registerFallback` 与 `renderIndex` 首页注入能力。
- [`@game-agent/host-authentication-token`](../authentication-token/README.zh.md) — 为浏览器页面请求签发认证后的 `Peer` 身份。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/host-frontend-static` 仅响应静态 HTTP 文件与 HTML 页面，不修改 LLM 请求或工具列表。

#### KV Cache 影响

本包不涉足模型提示词或会话记录，对 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

静态资源服务遵循单一兜底槽位与本地构建产物前提：

- 占用 `webServer.registerFallback` 唯一席位，同一 Web 服务上挂载多个 fallback 插件会冲突报错。
- 依赖磁盘上预先构建完毕的 `distIndex` 产物，不负责拉起或反向代理前端开发服务器。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
