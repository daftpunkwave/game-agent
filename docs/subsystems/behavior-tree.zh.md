# 行为树子系统

[English](behavior-tree.md) | 中文

[`@game-agent/behavior-tree`](../../packages/behavior/behavior-tree/README.zh.md) 为 `game-agent.tree/v1` 文档提供校验、确定性单步 tick 执行、blackboard（黑板）存储、活动时段计算以及按节点路径编辑能力。

## 边界与核心不变量

- **认知包隔离**：禁止任何 Node.js I/O 导入。当前时间仅经由 `TreeHost.now()` 获取，长耗时动作与 AI 决策通过句柄接口（`startAction`、`startDecision`、`handleStatus`）异步推进，事件则通过游标接口（`currentCursor`、`countEventsAfter`）查询。
- **事件驱动的休眠**。`TreeRunner.tick()` 通过 `wakeAt` 报告当前 `cooldown`、`schedule` 和 `wait-event` 中最早的截止时间。优先级任务释放执行名额时，运行器也可以请求立即进行下一次 tick。
- **黑板跨版本保留**：当行为树因模板灰度发布被替换时，`TreeRunner` 中的 `blackboard` 状态保留不变，确保已有运行上下文平滑延续。

## 优先级调度

`selector` 从运行中的子节点继续执行。`priority` 在每次 tick 重新选择任务。它的直接子节点只能是 `task`，每个任务包装一棵子树。完整节点见[包内示例](../../packages/behavior/behavior-tree/README.zh.md#priority-example)。

1. **准入。** 运行器先检查 `when` 条件，再推进选中的任务。未启动的任务需要满足全部条件。省略 `when` 表示无条件准入。未获得执行名额的候选任务要在下一次 tick 重新检查条件。条件变化不会取消运行中或已挂起任务的资格。
2. **选择。** 每个节点有 `maxConcurrent` 个执行名额，默认为 1。任务默认允许抢占。已运行且设置了 `interruptible: false` 的任务先保留名额。剩余名额按整数优先级从高到低分配。同分时依次优先选择运行中、已挂起、尚未启动的任务。若仍然相同，则按声明顺序选择。
3. **挂起。** 被抢占的任务保留 `sequence` 执行位置、`parallel` 子节点结果，以及 `wait-event` 的原始游标和截止时间。等待节点恢复时仍能读取挂起期间收到的事件。宿主决定是否保留各异步叶子节点的句柄。
4. **完成。** 父节点进入 `priority` 时开始一轮调度。首次选择时没有就绪任务则失败。只要有任务正在执行或等待名额，节点就保持 `running`。同一轮中，已结束的任务只有在运行器观察到准入条件先不满足、随后重新满足时，才能再次启动。本轮结束时，只要有任务失败，节点便返回 `failure`，否则返回 `success`。

可选的 `TreeHost.onTask` 钩子报告 `started`、`suspended`、`resumed`、`success` 和 `failure` 状态变化。挂起时，`interruptHandle(handle, 'suspend')` 返回 `'retain'` 表示恢复后继续轮询，返回 `'restart'` 表示恢复后重新启动该叶子节点。宿主未实现该钩子时默认保留挂起的句柄。运行器丢弃子树时，会对每个未完成的句柄调用 `interruptHandle(handle, 'discard')`，无论返回值如何都会清除本地状态。

对于模型请求或已确认尚未发出的指令，宿主可以先取消本次工作，再允许恢复时重启。已经发出的指令仍需等待结算。挂起任务不会撤回指令，也不授权重新发送。

## 核心模块

| 文件 | 主要导出 | 职责 |
|---|---|---|
| [`definition.ts`](../../packages/behavior/behavior-tree/src/definition.ts) | `TREE_FORMAT`、`NODE_TYPES`、`TreeDefinition`、`NodeDefinition`、`PriorityNode`、`TaskNode`、`childrenOf`、`childPath` | 带版本的 JSON 抽象语法与稳定节点路径寻址（`root/0/1`） |
| [`validate.ts`](../../packages/behavior/behavior-tree/src/validate.ts) | `validateTreeDefinition`、`TreeValidation`、`TreeCatalogs`、`TreeProblem` | 结构与字段校验，支持传入已知条件/动作目录进行引用检查 |
| [`conditions.ts`](../../packages/behavior/behavior-tree/src/conditions.ts) | `ConditionRegistry` | 纯条件谓词注册表，内置 `always` 及 `blackboard.*` 检查 |
| [`schedule.ts`](../../packages/behavior/behavior-tree/src/schedule.ts) | `isWithinWindows`、`nextWindowBoundary` | 支持跨午夜与固定 UTC 偏移的每日 `HH:MM` 时段算术 |
| [`runner.ts`](../../packages/behavior/behavior-tree/src/runner.ts) | `TreeRunner`、`TreeHost`、`TickResult`、`HandleStatus`、`LeafOutcome` | 支持 `$blackboard` 参数插值与 `store` 写回的确定性步进执行器 |
| [`edit.ts`](../../packages/behavior/behavior-tree/src/edit.ts) | 节点列表与路径编辑函数 | 提供 `listNodes` 节点遍览与按路径不可变修改树的辅助能力 |

JSON 节点语义与编写示例见[编写行为树](../cookbook/authoring-behavior-trees.zh.md)。
