# 应用程序（`apps/`）

[English](README.md) | 中文

`apps/` 工作区存放基于 `@game-agent/*` 包构建、直接面向用户的可执行应用程序。

## 目录索引

| 目录 | 包名 | 职责 |
|---|---|---|
| [`cli/`](cli/README.zh.md) | `@game-agent/cli` | `game-agent` 命令行入口，支持行为树（behavior tree）校验、模拟运行、集群（fleet）管理、MCP 连接运行与 `--profile` 启动器 |
| [`web/`](web/README.zh.md) | `@game-agent/web-frontend` | `web` 配置的浏览器页面：`@game-agent/client-web` 启动外壳的 Vite 构建，由 `@game-agent/web-app` 提供 |

## 约定

- 应用程序在入口处显式组装各工作区包，并与 `packages/` 遵循相同的 TypeScript 复合项目配置（`pnpm sync:projects`）及文件头门禁（`pnpm check:headers`）。
- 各应用如何组装 `TransportAdapter`、`DecisionEngine` 与 `GameAgentHost`，详见 [docs/architecture.zh.md](../docs/architecture.zh.md)。
