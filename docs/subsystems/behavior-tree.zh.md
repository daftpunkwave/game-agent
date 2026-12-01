# 行为树子系统

[English](behavior-tree.md) | 中文

[`@game-agent/behavior-tree`](../../packages/behavior/behavior-tree/README.zh.md) 为 `game-agent.tree/v1` 文档提供校验、确定性单步 tick 执行、blackboard（黑板）存储、活动时段计算以及按节点路径编辑能力。

## 边界与核心不变量

- **认知包隔离**：禁止任何 Node.js I/O 导入。当前时间仅经由 `TreeHost.now()` 获取，长耗时动作与 AI 决策通过句柄接口（`startAction`、`startDecision`、`handleStatus`）异步推进，事件则通过游标接口（`currentCursor`、`countEventsAfter`）查询。
- **零空转休眠调度**：`TreeRunner.tick()` 汇总处于运行态的 `cooldown`、`schedule` 与 `wait-event` 截止时间并算出 `wakeAt`，使外层运行时可直接休眠到下一次事件或时间边界，从根源避免忙等轮询。
- **黑板跨版本保留**：当行为树因模板灰度发布被替换时，`TreeRunner` 中的 `blackboard` 状态保留不变，确保已有运行上下文平滑延续。

## 核心模块

| 文件 | 主要导出 | 职责 |
|---|---|---|
| [`definition.ts`](../../packages/behavior/behavior-tree/src/definition.ts) | `TREE_FORMAT`、`NODE_TYPES`、`TreeDefinition`、`NodeDefinition`、`childrenOf`、`childPath` | 带版本的 JSON 抽象语法与稳定节点路径寻址（`root/0/1`） |
| [`validate.ts`](../../packages/behavior/behavior-tree/src/validate.ts) | `validateTreeDefinition`、`TreeValidation`、`TreeCatalogs`、`TreeProblem` | 结构与字段校验，支持传入已知条件/动作目录进行引用检查 |
| [`conditions.ts`](../../packages/behavior/behavior-tree/src/conditions.ts) | `ConditionRegistry` | 纯条件谓词注册表，内置 `always` 及 `blackboard.*` 检查 |
| [`schedule.ts`](../../packages/behavior/behavior-tree/src/schedule.ts) | `isWithinWindows`、`nextWindowBoundary` | 支持跨午夜与固定 UTC 偏移的每日 `HH:MM` 时段算术 |
| [`runner.ts`](../../packages/behavior/behavior-tree/src/runner.ts) | `TreeRunner`、`TreeHost`、`TickResult`、`HandleStatus`、`LeafOutcome` | 支持 `$blackboard` 参数插值与 `store` 写回的确定性步进执行器 |
| [`edit.ts`](../../packages/behavior/behavior-tree/src/edit.ts) | 节点列表与路径编辑函数 | 提供 `listNodes` 节点遍览与按路径不可变修改树的辅助能力 |

JSON 节点语义与编写示例见[编写行为树](../cookbook/authoring-behavior-trees.zh.md)。
