---
description: "transport 包分组：游戏接入的两端，从供 agent 使用的 TransportAdapter 实现，到 MCP 游戏服务端绑定及其服务的模拟游戏。"
kind: "package-group"
---

# transport/ — 游戏传输适配器

[English](README.md) | 中文

## 概述

`transport/` 包分组包含游戏接入的两端。agent 一侧的适配器（adapter）实现 `@game-agent/contracts` 定义的 [`TransportAdapter`](../protocol/contracts/README.zh.md) 端口：连接暴露 MCP 工具的游戏或桥接服务时选用 `@game-agent/transport-mcp`，确定性内存测试选用 `@game-agent/transport-simulated`。游戏一侧，`@game-agent/mcp-game-server` 按同一套 MCP 约定提供任意 `GameService`，`@game-agent/simulated-game-server` 用它提供多账号的 `@game-agent/simulated-game`。这些包都不依赖认知包或 kernel（插件内核）；可见性裁剪由协议包在投递之后执行。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

下方每个目录都是独立的库包：

| 包目录 | 职责 |
|---|---|
| [`transport-mcp/`](transport-mcp/README.zh.md) | 将 Streamable HTTP 或 stdio MCP 服务端桥接为 `TransportAdapter` 动作、快照、状态查询与游标轮询事件 |
| [`transport-simulated/`](transport-simulated/README.zh.md) | 基于注入 `Clock` 提供确定性内存农场模拟游戏，用于测试、演示及可见性策略校验 |
| [`mcp-game-server/`](mcp-game-server/README.zh.md) | 按 `transport-mcp` 解析的约定，通过 MCP 为每个请求的已认证账号提供任意 `GameService` |
| [`simulated-game/`](simulated-game/README.zh.md) | 与协议无关的多账号游戏：需要结算时间的工作、来袭、聊天、加速时钟与账号数据存储 |
| [`simulated-game-server/`](simulated-game-server/README.zh.md) | 模拟游戏的回环 HTTP 服务端：每账号 MCP 端点、账号数据 API、时钟控制（`game-agent sim-server`） |

<a id="related-documentation"></a>
## 相关文档

- [传输子系统](../../docs/subsystems/transport.zh.md) — 适配器通用约定、能力声明与协议对比。
- [新增游戏适配器](../../docs/cookbook/adding-a-game-adapter.zh.md) — 实现新 `TransportAdapter` 与 `VisibilityPolicy` 的分步指南。
- [`@game-agent/contracts`](../protocol/contracts/README.zh.md) — 端口类型定义（`TransportAdapter`、`ActionSpec`、`CommandReceipt`、`RawSnapshot`、`RawGameEvent`）。
- [工作区包分组](../README.zh.md) — 仓库分层依赖规则与全部分组索引。

<a id="dev-note"></a>
## 开发备注

无。
