# 示例：`simulated-farm`

[English](README.md) | 中文

本示例提供一份面向内置确定性模拟农场游戏（`@game-agent/transport-simulated`）的 `game-agent.tree/v1` 行为树（behavior tree）文件（[`tree.json`](tree.json)）。

## 示例涵盖特性

- **`schedule` 活动时段窗口**：在东八区（`utcOffsetMinutes: 480`）下将活动时间限制在 `07:00-12:00` 与 `18:00-23:30`。
- **规则优先的选择器（`selector`）**：当 `!city.upgrading` 且 `city.wood >= city.upgradeCost` 时优先执行农田升级；否则按 20 分钟 `cooldown`（冷却时间）采集木材；若无规则命中，则每小时至多触发一次提供 `["gather", "say"]` 工具的 `decision` AI 决策节点。

## 运行方式

```sh
pnpm game-agent tree validate examples/simulated-farm/tree.json
pnpm game-agent tree outline examples/simulated-farm/tree.json
pnpm game-agent simulate --tree examples/simulated-farm/tree.json --hours 8 --step-minutes 5 --category decision,settlement
```

`simulate` 命令注入了确定性的 `ManualClock`、`SeededRng` 与 `ScriptedModelAdapter` 占位策略，因此在给定行为树与 `--seed` 时，每次运行结果完全可复现。
