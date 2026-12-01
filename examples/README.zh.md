# 运行示例（`examples/`）

[English](README.md) | 中文

`examples/` 目录提供可直接运行的配置、行为树（behavior tree）与可见性策略文件，用于学习与测试 **game-agent**。

## 示例列表

| 示例 | 用途 | 核心文件 |
|---|---|---|
| [`simulated-farm/`](simulated-farm/README.zh.md) | 针对进程内模拟农场游戏运行的确定性行为树示例 | `tree.json` |
| [`local-mcp-game/`](local-mcp-game/README.zh.md) | 对接本地 MCP 游戏服务的 agent（智能体）配置、可见性策略与行为树示例 | `agent.json`、`tree.json`、`visibility.json` |
| [`simulated-game-server/`](simulated-game-server/README.zh.md) | 两个纯规则 agent 游玩 `game-agent sim-server` 提供的多账号模拟游戏 | `agent.json`、`agent-2.json`、`tree.json`、`visibility.json` |

## 前置准备

通过 CLI（命令行界面）运行示例前，请先构建仓库：

```sh
pnpm install
pnpm build
```
