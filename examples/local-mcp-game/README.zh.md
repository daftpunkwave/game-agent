# 示例：`local-mcp-game`

[English](README.md) | 中文

本示例展示如何为对外暴露 MCP streamable-HTTP 端点的本地游戏或桥接程序配置 `game-agent run`。

## 文件说明

| 文件 | 职责 |
|---|---|
| [`agent.json`](agent.json) | 定义 agent（智能体）标识、MCP 端点配置（`url`、`snapshotTool`、`canPauseGameTime`）、模型配置（`baseUrl`、`model`、`apiKeyEnv`）、`gameRules`、`persona`、每日配额 `quota`、抖动 `jitter` 与追踪文件 `trace` 路径 |
| [`tree.json`](tree.json) | 行为树（behavior tree）配置：先按 20 分钟冷却执行固定农事动作（`water_crops`、`harvest_crops`），未命中时交由兜底 `decision` 节点决策 |
| [`visibility.json`](visibility.json) | 可见性策略：将 `text.content` 加入白名单，并设置预算上限（`maxStringLength: 6000`、`maxArrayItems: 50`、`maxFieldsPerView: 50`） |

## 运行方式

1. 编辑 [`agent.json`](agent.json)，填入实际的 MCP 服务 URL、`snapshotTool`、模型 `baseUrl` 与 `model` 名称，并根据游戏 MCP 工具目录调整 [`tree.json`](tree.json) 中的动作和工具名。
2. 导出 `apiKeyEnv` 指定的环境变量（默认为 `MODEL_API_KEY`）后启动 agent：

```sh
MODEL_API_KEY=... pnpm game-agent run --config examples/local-mcp-game/agent.json
```
