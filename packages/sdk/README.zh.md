---
description: "sdk 包分组：基于 stdio 的换行分隔 JSON-RPC 线协议库（sdk-protocol）、面向进程外客户端的 JSON-RPC 服务端插件（sdk-jsonrpc-server）以及启动它的 TypeScript 客户端（sdk-client）。"
kind: "package-group"
---

# `sdk/` — 进程外 SDK 协议与服务端

[English](README.md) | 中文

## 概述

`sdk/` 分组通过 stdio 上的换行分隔 JSON-RPC 2.0 协议向进程外 TypeScript 与 Python SDK 客户端暴露 **game-agent** 运行时。`@game-agent/sdk-protocol` 提供行分隔流传输实现及带类型的请求、响应与通知结构（`game-agent-sdk-runtime`）；`@game-agent/sdk-jsonrpc-server` 作为 Kernel 插件挂载，驱动会话创建恢复、原生命令、审批提问回调与优雅停机，`@game-agent/sdk-client` 则在另一个 Node 程序中启动并驱动该运行时。当你需要将 **game-agent** 作为子进程运行时嵌入外部 SDK 时选用本分组。生产环境将 `process.stdout` 专用于协议帧，profile 中不得挂载 stdout 日志插件。

## 目录

- [包含的包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包含的包

本分组由三个包组成，分别负责共享线协议契约、服务端 Kernel 插件实现与客户端库：

| 包 | 职责 | 核心导出 |
|---|---|---|
| [`protocol/`](protocol/README.zh.md) | 共享 stdio JSON-RPC 行传输与命名线协议类型（`package-library`） | `JsonRpcLineTransport`、`JsonRpcResponseError`、`RigSdkRequestMap`、`RigSdkNotificationMap` |
| [`server/`](server/README.zh.md) | 处理 `initialize`、`session/*`、`shutdown` 与宿主回调的 Kernel 插件（`package-reference`） | `name`、`inject`、`Config`、`apply`、`RigSdkJsonRpcServer` |
| [`client/`](client/README.zh.md) | 启动 `game-agent --profile sdk` 并驱动会话的 TypeScript 客户端（`package-library`） | `GameAgent`、`RigSession`、`RigClient` |

<a id="related-documentation"></a>
## 相关文档

- [API、SDK 与引导子系统](../../docs/subsystems/api-and-sdk.zh.md) — 概览 SDK stdio 协议与 Typert RPC、BFF 控制器及组合包的定位。
- [核心子系统](../../docs/subsystems/core.zh.md) — 介绍 SDK 服务端所驱动的 `ctx.agents` 与 `ctx.sessions`。

<a id="dev-note"></a>
## 开发备注

无。
