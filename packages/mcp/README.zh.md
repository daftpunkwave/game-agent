---
description: "mcp 包分组：位于 packages/mcp/ 下的 MCP 客户端桥接（注册 MCP 服务器工具）、共享 MCP 资源工具，以及由设置驱动的 MCP 服务器管理器。"
kind: "package-group"
---

# `mcp/` — 把 MCP 服务器作为 agent 工具

[English](README.md) | 中文

## 概述

`mcp` 包分组让 agent 使用非游戏 MCP（Model Context Protocol）服务器提供的工具与资源。`@game-agent/mcp-client` 每个实例连接一个服务器，并把其工具注册到共享工具注册表；`@game-agent/mcp-resources` 通过三个共享工具提供服务器资源；`@game-agent/mcp-manager` 维护一组由设置驱动的客户端。MCP 工具与原生工具经过同一条工具执行流水线。游戏改用 `@game-agent/transport-mcp` 接入；除它之外，只有本分组的包导入 MCP SDK。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

三个包分别负责逐服务器连接、共享资源访问与运行时服务器管理。

| 包目录 | 服务 / 插件 | 职责 |
|---|---|---|
| [`mcp-client/`](mcp-client/README.zh.md) | `mcp-client` | 每个实例一个 MCP 服务器，工具注册为 `mcp__<server>__<tool>` |
| [`mcp-resources/`](mcp-resources/README.zh.md) | `ctx.mcpResources`（`McpResourceRuntime`） | 按作用域划分的资源注册表与共享资源工具 |
| [`mcp-manager/`](mcp-manager/README.zh.md) | `ctx.mcpManager`（`McpServerManager`） | 由设置驱动的客户端集合，支持状态、重启、探测与 OAuth |

<a id="related-documentation"></a>
## 相关文档

- [`@game-agent/tools`](../core/tools/README.zh.md) — MCP 工具所经过的工具注册表与执行流水线。
- [`@game-agent/transport-mcp`](../transport/transport-mcp/README.zh.md) — 通过传输适配器以 MCP 接入游戏。
- [`@game-agent/system-prompt`](../core/system-prompt/README.zh.md) — 承载服务器 instructions 与资源服务器名的段落注册表。

<a id="dev-note"></a>
## 开发备注

无。
