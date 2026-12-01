---
description: "api 包分组：Typert 远程网关、方法级权限控制、事件转发装配以及各领域 BFF 控制器。"
kind: "package-group"
---

# `api/` — 远程网关与领域控制器

[English](README.md) | 中文

## 概述

`api` 分组承载 **game-agent** 的前后端分离（BFF）远程控制平面。[`@game-agent/api-remote-gateway`](remote-gateway/README.zh.md) 通过 `ctx.connection` 分派 Typert RPC 调用与多路复用 WebSocket 流；[`@game-agent/api-remote-access`](remote-access/README.zh.md) 对非所有者执行方法级权限裁决；[`@game-agent/api-remotes`](remotes/README.zh.md) 装配宿主转发事件；六个领域控制器（`job-controller`、`session-controller`、`settings-controller`、`terminal-controller`、`workspace-controller`、`workspace-files`）向客户端暴露强类型状态与命令接口。

## 目录

- [包列表](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包列表

`packages/api/` 下包含九个直属插件包：

| 包目录 | 服务键 | 职责 |
|---|---|---|
| [`remote-gateway/`](remote-gateway/README.zh.md) | `ctx.typertGateway`；客户端上为 `ctx.remote` | 运行时 Typert RPC 分发器、WebSocket 流复用与远程事件端点；其 `./client` 入口在浏览器或 Node 客户端中安装 `ctx.remote` |
| [`remote-access/`](remote-access/README.zh.md) | `ctx.remoteAccess` | 非所有者 `Peer` 的方法级访问控制（`decide`、`allows`）与访问权限快照 |
| [`remotes/`](remotes/README.zh.md) | — | 将应用选定事件白名单（`API_REMOTE_FORWARDED_EVENTS`）转发到网关的 BFF 装配壳 |
| [`job-controller/`](job-controller/README.zh.md) | `ctx.jobController` | `job` 远程命名空间：推送任务清单、有界输出流与终止任务命令 |
| [`session-controller/`](session-controller/README.zh.md) | `ctx.sessionController` | `session` 远程命名空间：冷读列表、指令下发、助手流、技能目录与文件引用 |
| [`settings-controller/`](settings-controller/README.zh.md) | `ctx.settingsController`、`ctx.credentialsController` | `settings` 与 `credentials` 远程命名空间：脱敏配置与凭据读写 |
| [`terminal-controller/`](terminal-controller/README.zh.md) | `ctx.terminalController` | `terminal` 远程命名空间：Shell 发现、终端屏幕恢复与交互式 PTY 控制 |
| [`workspace-controller/`](workspace-controller/README.zh.md) | `ctx.workspaceController`、`ctx.directoryPickerController` | `workspace` 远程指令、断线重连安全状态流与目录选择接口 |
| [`workspace-files/`](workspace-files/README.zh.md) | `ctx.workspaceFiles` | `workspaceFiles` 远程命名空间：有界文本/字节读取、目录列表、全文搜索与变更订阅 |

<a id="related-documentation"></a>
## 相关文档

- [`packages/`](../README.zh.md) — 工作区包索引与分层规则。
- [`typert/`](../typert/README.zh.md) — 构建期类型反射与 `@Remote` 描述符协议。
- [`client/`](../client/README.zh.md) — 承载 `/api` 鉴权 HTTP 请求的客户端传输层（`ctx.connection`）。
- [API、SDK 与引导子系统](../../docs/subsystems/api-and-sdk.zh.md) — 远程控制器、Typert RPC 与宿主集成总览。

<a id="dev-note"></a>
## 开发备注

无。
