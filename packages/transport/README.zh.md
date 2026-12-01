---
description: "transport 包分组：将无头游戏客户端连接至外部游戏与内存模拟环境的 TransportAdapter 实现集合。"
kind: "package-group"
---

# transport/ — 游戏传输适配器

[English](README.md) | 中文

## 概述

`transport/` 包分组将各类游戏线协议隔离在 `@game-agent/contracts` 定义的 [`TransportAdapter`](../protocol/contracts/README.zh.md) 端口之后。每个适配器（adapter）负责转换游戏动作、玩家可见状态快照、指令回执与服务端事件，且不依赖认知包或 kernel（插件内核）。连接暴露 MCP 工具的本地模组或桥接服务时选用 `@game-agent/transport-mcp`；运行确定性内存模拟与测试时选用 `@game-agent/transport-simulated`。可见性裁剪与安全边界由协议包在传输投递之后统一强制执行。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

下方每个目录均以独立库包形式实现 `TransportAdapter`：

| 包目录 | 职责 |
|---|---|
| [`transport-mcp/`](transport-mcp/README.zh.md) | 将 Streamable HTTP 或 stdio MCP 服务端桥接为 `TransportAdapter` 动作、快照、状态查询与游标轮询事件 |
| [`transport-simulated/`](transport-simulated/README.zh.md) | 基于注入 `Clock` 提供确定性内存农场模拟游戏，用于测试、演示及可见性策略校验 |

<a id="related-documentation"></a>
## 相关文档

- [传输子系统](../../docs/subsystems/transport.zh.md) — 适配器通用约定、能力声明与协议对比。
- [新增游戏适配器](../../docs/cookbook/adding-a-game-adapter.zh.md) — 实现新 `TransportAdapter` 与 `VisibilityPolicy` 的分步指南。
- [`@game-agent/contracts`](../protocol/contracts/README.zh.md) — 端口类型定义（`TransportAdapter`、`ActionSpec`、`CommandReceipt`、`RawSnapshot`、`RawGameEvent`）。
- [工作区包分组](../README.zh.md) — 仓库分层依赖规则与全部分组索引。

<a id="dev-note"></a>
## 开发备注

无。
