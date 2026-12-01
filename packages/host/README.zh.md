---
description: "host 包分组：HTTP/HTTPS Web 服务、令牌 Cookie 认证、工作区目录选择、静态前端托管与插件清单投影。"
kind: "package-group"
---

# `host/` — Web 宿主服务与认证

[English](README.md) | 中文

## 概述

`host` 分组为 **game-agent** 提供 Web 图形界面宿主基础设施。[`@game-agent/host-webserver`](webserver/README.zh.md) 管理 HTTP/HTTPS 路由、WebSocket 升级与首页数据注入；[`@game-agent/host-authentication-token`](authentication-token/README.zh.md) 签发启动令牌与会话 Cookie；[`@game-agent/host-frontend-static`](frontend-static/README.zh.md) 托管前端静态资源；[`@game-agent/host-directory-picker`](directory-picker/README.zh.md) 定义工作区目录选择 seam；[`@game-agent/host-plugin-inventory`](plugin-inventory/README.zh.md) 向前端投影运行时的 Loader 插件状态。

## 目录

- [包列表](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包列表

`packages/host/` 下包含五个直属插件包：

| 包目录 | 服务键 | 职责 |
|---|---|---|
| [`webserver/`](webserver/README.zh.md) | `ctx.webServer` | HTTP/HTTPS 监听、具名/资源/升级路由、兜底路由、gzip 压缩与首页结构化注入 |
| [`authentication-token/`](authentication-token/README.zh.md) | — | 默认启动令牌与 HTTP Cookie 认证提供方，签发所有者 `Peer` 身份 |
| [`directory-picker/`](directory-picker/README.zh.md) | `ctx.directoryPicker` | 抽象工作区目录选择接口（支持原生对话框或远程浏览能力） |
| [`frontend-static/`](frontend-static/README.zh.md) | — | 占据 `webServer` 兜底位置的 SPA 静态资源服务器，带路径穿越校验 |
| [`plugin-inventory/`](plugin-inventory/README.zh.md) | — | 通过 Typert 导出 `ctx.loader` 实时插件状态的只读远程投影（`PluginInventoryGateway`） |

<a id="related-documentation"></a>
## 相关文档

- [`packages/`](../README.zh.md) — 工作区包索引与分层规则。
- [`client/`](../client/README.zh.md) — 挂载在 `ctx.webServer` 之上的 `/api` RPC 桥接与文件上传组件。
- [`api/`](../api/README.zh.md) — 宿主暴露的领域远程控制器与方法级访问控制。
- [API、SDK 与引导子系统](../../docs/subsystems/api-and-sdk.zh.md) — 宿主、远程网关与启动组合总览。

<a id="dev-note"></a>
## 开发备注

无。
