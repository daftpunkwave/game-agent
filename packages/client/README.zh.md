---
description: "client 包分组：经过鉴权的 HTTP/RPC 连接桥接器与流式文件上传服务。"
kind: "package-group"
---

# `client/` — 客户端连接与文件上传

[English](README.md) | 中文

## 概述

`client` 分组为 **game-agent** 提供客户端与宿主进程之间的通信通道。[`@game-agent/client-connection`](connection/README.zh.md) 实现带鉴权的 `/api` HTTP/Fetch RPC 桥接、DNS 重绑定安全围栏与断线重连策略配置；[`@game-agent/client-file-upload`](file-upload/README.zh.md) 负责流式接收会话级文件与图片上传并签发暂存回执。

## 目录

- [包列表](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包列表

`packages/client/` 下包含两个直属插件包：

| 包目录 | 服务键 | 职责 |
|---|---|---|
| [`connection/`](connection/README.zh.md) | `ctx.connection`、`ctx['connection.authentication']` | `/api` 鉴权 RPC 传输桥接、`Peer` 准入控制、受信任来源校验与浏览器重连策略 |
| [`file-upload/`](file-upload/README.zh.md) | `ctx.fileUploads` | 流式二进制/图片上传路由（`/api/session/uploadFileBinary`）与提示词附件绑定回执 |

<a id="related-documentation"></a>
## 相关文档

- [`packages/`](../README.zh.md) — 工作区包索引与分层规则。
- [`host/`](../host/README.zh.md) — 底层 HTTP Web 服务与令牌认证插件组。
- [`api/`](../api/README.zh.md) — 运行在客户端连接之上的 Typert 远程网关与领域控制器。
- [API、SDK 与引导子系统](../../docs/subsystems/api-and-sdk.zh.md) — 宿主、网关与客户端传输架构总览。

<a id="dev-note"></a>
## 开发备注

无。
