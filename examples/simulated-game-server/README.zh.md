# 示例：`simulated-game-server`

[English](README.md) | 中文

本示例用 `game-agent run` 游玩 `game-agent sim-server` 提供的多账号模拟游戏，使用纯规则的行为树（behavior tree），不需要模型。

## 文件

| 文件 | 职责 |
|---|---|
| [`agent.json`](agent.json) | agent `account-1`：MCP 端点、来自 `GAME_AGENT_SIM_SERVICE_KEY` 的服务凭据、消耗资源的工具、quota、jitter 与 trace 输出 |
| [`agent-2.json`](agent-2.json) | `account-2` 的同样配置 |
| [`tree.json`](tree.json) | 每两分钟一轮：有来袭时开启护盾；空闲且木材不少于 80 时升级农田；否则采集木材 |
| [`visibility.json`](visibility.json) | 白名单放行行为树读取的 `clock`、`city`、`army` 与 `threats` 字段，以及结算、来袭与聊天事件字段 |

## 运行

服务凭据从 `GAME_AGENT_SIM_SERVICE_KEY` 读取，并通过 `Authorization: Bearer` 请求头发送。配置文件只保存环境变量名称。

```sh
export GAME_AGENT_SIM_SERVICE_KEY=local-dev-service-key-0001
pnpm game-agent sim-server --port 18090 --rate 60
# in two other terminals
pnpm game-agent run --config examples/simulated-game-server/agent.json
pnpm game-agent run --config examples/simulated-game-server/agent-2.json
```

`--rate 60` 表示真实 1 分钟对应游戏 1 小时；回执按共享时钟报告结算时间，所以 agent 无需改动。轨迹写入配置旁的 `traces/`。同时设置 `GAME_AGENT_SIM_CONTROL_KEY` 后，可通过 `POST /control/clock` 暂停、单步推进或修改倍率。
