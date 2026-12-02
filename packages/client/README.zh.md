---
description: "client 包分组：鉴权 RPC 连接的宿主侧与客户端侧、同步配置类型、客户端存储与流式文件上传服务。"
kind: "package-group"
---

# `client/` — 客户端连接、存储与文件上传

[English](README.md) | 中文

## 概述

`client` 分组为 **game-agent** 提供客户端与宿主之间的通信通道。[`@game-agent/client-connection`](connection/README.zh.md) 在宿主侧实现带鉴权的 `/api` RPC 桥接与 DNS 重绑定安全围栏，并通过其 `./client` 入口为浏览器或 Node 客户端提供带重连循环的 HTTP 与 WebSocket 载体。[`@game-agent/client-file-upload`](file-upload/README.zh.md) 负责流式接收会话级文件与图片上传并签发暂存回执。[`@game-agent/client-config`](config/README.zh.md) 与 [`@game-agent/client-store`](store/README.zh.md) 提供客户端代码所依赖的同步配置类型与可观察存储引擎。

## 目录

- [包列表](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包列表

`packages/client/` 下包含五个直属包；`store/` 与 `attach/` 是库包，其余为插件包：

| 包目录 | 服务键 | 职责 |
|---|---|---|
| [`attach/`](attach/README.zh.md) | 无（`game-agent-attach` 命令） | 运行中宿主的终端客户端：跟随会话、发送消息、回答审批与提问 |
| [`config/`](config/README.zh.md) | `ctx.config`（仅声明） | 宿主同步给客户端的插件配置类型；两侧均不注册任何内容 |
| [`connection/`](connection/README.zh.md) | `ctx.connection`、`ctx['connection.authentication']` | `/api` 鉴权 RPC 传输桥接、`Peer` 准入控制、受信任来源校验与浏览器重连策略；`./client` 入口安装客户端载体 |
| [`file-upload/`](file-upload/README.zh.md) | `ctx.fileUploads` | 流式二进制/图片上传路由（`/api/session/uploadFileBinary`）与提示词附件绑定回执 |
| [`store/`](store/README.zh.md) | 无 | 可观察快照与存储契约，以及基于 Zustand/Immer 的存储引擎 |

这里的客户端代码运行在浏览器中（`gameAgent.client.platform: "web"`，经 `./client` 入口加载），或运行在 Node.js 中（`"node"`）。Node 客户端包（例如终端客户端 [`attach/`](attach/README.zh.md)）以 `bin` 入口提供命令；CLI 与其他宿主代码以子进程运行它们，从不导入。规则见 [`packages/AGENTS.md`](../AGENTS.md)，由 `pnpm check:boundaries` 强制执行。

<a id="related-documentation"></a>
## 相关文档

- [`packages/`](../README.zh.md) — 工作区包索引与分层规则。
- [`host/`](../host/README.zh.md) — 底层 HTTP Web 服务与令牌认证插件组。
- [`api/`](../api/README.zh.md) — 运行在客户端连接之上的 Typert 远程网关与领域控制器。
- [API、SDK 与引导子系统](../../docs/subsystems/api-and-sdk.zh.md) — 宿主、网关与客户端传输架构总览。

<a id="dev-note"></a>
## 开发备注

无。
