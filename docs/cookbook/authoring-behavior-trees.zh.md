# 编写行为树

[English](authoring-behavior-trees.md) | 中文

**game-agent** 中的行为树均是遵循 `game-agent.tree/v1` 格式的纯 JSON 文档（由 `@game-agent/behavior-tree` 校验与执行）。建议将确定性规则放在树的上层分支，把有界 `decision` 叶子节点留作需要模型判断时的兜底策略。

## 1. 顶层结构

行为树文档必须包含 `format`（固定为 `"game-agent.tree/v1"`）、非空字符串 `id`、正整数 `version` 以及 `root` 根节点（`title` 与 `description` 可选）。每个节点在树中都拥有稳定的结构路径（如 `root`、`root/0`、`root/0/1`），用于错误定位、trace 记录以及按路径增量编辑。

## 2. 节点类型总览

| 类别 | 节点 `type` | 执行语义 |
|---|---|---|
| 组合节点 | `sequence` | 按从左到右顺序评估 `children`，遇到第一个 `failure` 或 `running` 即停止 |
| 组合节点 | `selector` | 按从左到右顺序评估 `children`，遇到第一个 `success` 或 `running` 即停止 |
| 组合节点 | `parallel` | 每次 tick 评估全部 `children`，至少有 `successThreshold` 个子节点成功时返回 `success` |
| 装饰器 | `inverter` | 将 `child` 返回的 `success` 与 `failure` 对调 |
| 装饰器 | `cooldown` | 在 `child` 上次成功后经历 `ms` 毫秒前直接返回 `failure` |
| 装饰器 | `schedule` | 仅在按 `utcOffsetMinutes`（`-840..840`）换算后的每日 `windows`（`HH:MM` 区间）内运行 `child` |
| 叶子节点 | `condition` | 携带可选 `args` 调用已注册的条件谓词 `check` |
| 叶子节点 | `action` | 执行游戏指令 `action`（`args` 支持 `{ "$blackboard": "key" }` 黑板插值），可选通过 `store` 保存结果 |
| 叶子节点 | `decision` | 触发 `DecisionEngine`，附带 `purpose`、非空 `tools` 白名单、`maxProposals`、`timeoutMs` 与可选 `store` 键 |
| 叶子节点 | `wait-event` | 高效等待事件收件箱出现匹配的 `eventType` 事件，或达到 `timeoutMs` 后超时 |
| 叶子节点 | `set` | 向 blackboard 写入键值对（`key`、`value`）并返回 `success` |

## 3. 内置条件谓词

除游戏插件注册的领域条件外，`ConditionRegistry.withBuiltins()` 默认提供五个纯黑板断言：

- `always`：恒返回 `true`。
- `blackboard.exists`：当 `args.key` 在黑板中存在时返回 `true`。
- `blackboard.equals`：比较 `blackboard.get(args.key)` 与 `args.value` 是否相等。
- `blackboard.atLeast`：判断数值型 `blackboard.get(args.key) >= args.value`。
- `blackboard.atLeastKey`：判断数值型 `blackboard.get(args.key) >= blackboard.get(args.minKey)`。

## 4. 本地校验与模拟验证

在连接实时游戏服务器或发布到集群之前，先在本地校验结构并运行确定性模拟：

```sh
pnpm game-agent tree validate path/to/tree.json
pnpm game-agent tree outline path/to/tree.json
pnpm game-agent simulate --tree examples/simulated-farm/tree.json --hours 8 --step-minutes 5 --category decision,settlement
```

[`examples/simulated-farm/tree.json`](../../examples/simulated-farm/tree.json) 展示了如何将 `schedule`、`selector`、`sequence`、`condition`、`cooldown`、`action` 与限频的 `decision` 兜底组合在一棵树中。
