---
description: "版本化 game-agent.tree/v1 行为树格式、校验器、不可变路径编辑、ConditionRegistry、每日时段窗口计算与确定性 TreeRunner。"
kind: "package-library"
---

# @game-agent/behavior-tree

[English](README.md) | 中文

## 概述

`@game-agent/behavior-tree` 支持调用方在 agent（智能体）侧定义、校验、编辑并步进执行 `game-agent.tree/v1` 行为树（behavior tree）。`@game-agent/agent-runtime` 等运行时包、`@game-agent/fleet` 等集群（fleet）管理模块以及 `game-agent tree` CLI（命令行界面）子命令通过它管理反应式逻辑与有界 AI（人工智能）`decision` 节点。调用方将非可信 JSON 传入 `validateTreeDefinition` 校验，并通过 `TreeRunner.tick()` 推进执行。作为认知包，本包不执行任何 Node.js I/O，时间、事件、动作与决策均通过 `TreeHost` 委托。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

### 何时选用

每当需要校验 `game-agent.tree/v1` JSON 文档、执行版本递增的结构编辑（`replaceNode`、`insertChild`、`removeNode`）、判断每日活跃时段窗口，或在 agent 运行时及测试中逐 tick 运行行为树时，应选用 `@game-agent/behavior-tree`。本包是纯函数与类库，不提供 kernel（插件内核）插件入口；基于 kernel 的应用通过 `@game-agent/agent-runtime` 与 `@game-agent/boot` 间接使用。

### 入口用法

调用 `validateTreeDefinition` 校验非可信 JSON（可传入 `TreeCatalogs` 检查已知 `condition` 与 `action` 名称），通过 `ConditionRegistry.withBuiltins()` 构建条件注册表，并传入 `TreeHost` 实例驱动 `TreeRunner`。完整导出约定见 [`src/index.ts`](src/index.ts)。

```ts
import { ConditionRegistry, TreeRunner, validateTreeDefinition } from '@game-agent/behavior-tree'

const conditions = ConditionRegistry.withBuiltins()
const validation = validateTreeDefinition(rawTree, { conditions: conditions.names() })
if (!validation.ok) {
  throw new Error(validation.problems.map((p) => `${p.path}: ${p.message}`).join('\n'))
}

const runner = new TreeRunner(validation.tree, host, conditions)
const result = runner.tick() // { status: 'running' | 'success' | 'failure', visited, wakeAt? }
```

遇到非法输入时，`validateTreeDefinition` 返回包含所有节点路径错误（`root/0/...`）的 `{ ok: false, problems }` 而不抛出异常；`TreeRunner.tick()` 捕获断言或 `TreeHost` 启动抛错，并将其转为叶子失败状态通过 `onLeaf` 回调上报。

<a id="priority-example"></a>
### 按优先级调度任务

紧急任务需要抢占运行中的分支时，可以使用 `priority` 节点。将下面的节点放到树的 `root` 字段中。宿主提供 `acknowledge` 动作，并更新黑板上的 `urgent` 标记。

```json
{
  "type": "priority",
  "maxConcurrent": 1,
  "children": [
    {
      "type": "task",
      "priority": 100,
      "when": [{ "check": "blackboard.equals", "args": { "key": "urgent", "value": true } }],
      "child": { "type": "action", "action": "acknowledge" }
    },
    {
      "type": "task",
      "priority": 0,
      "child": { "type": "wait-event", "eventType": "ready", "timeoutMs": 30000 }
    }
  ]
}
```

`urgent` 初始为假时，第二个任务等待 `ready` 事件。将标记设为真后，第一个任务在下一次 tick 获得执行名额。动作完成后，等待节点按原游标和截止时间恢复。本轮调度中，标记持续为真不会重复触发该动作。

`children` 必须是非空的 `task` 数组。每个任务需要一个安全整数 `priority` 和一个 `child`。可选的 `when` 包含一个或多个谓词，每个谓词提供 `check` 和可选的 `args`。`maxConcurrent` 的取值范围是 1 到任务数，默认为 1。为任务设置 `interruptible: false`，可使其在启动后保留执行名额。同分排序、完成条件和宿主中断规则见[行为树子系统](../../../docs/subsystems/behavior-tree.zh.md)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

`TreeRunner` 每次 tick 从 `root` 同步求值，按节点路径记录组合节点的进度和异步句柄。宿主启动动作与决策，通过 `handleStatus` 报告进度，还可实现 `interruptHandle` 来控制挂起或移除节点时如何处理未完成的工作。

`TreeRunner.checkpoint()` 会将树身份、定义签名、本地黑板、组合节点进度、事件等待和冷却截止时间保存为 JSON 安全数据。`restore()` 要求树 id、版本和定义签名一致。进程内的动作和决策句柄不会写入检查点，因为运行时会保护账本中的未结意图，而不序列化不透明句柄。已确认成功的句柄结果可以作为值保存，干净检查点恢复后不会重放已完成的叶子节点。失败或取消的句柄会交由替代运行时重新评估。

`TickResult.wakeAt` 报告时段边界、冷却结束、事件超时或任务名额释放所请求的最早唤醒时间。`action` 从共享黑板读取 `{ "$blackboard": "key" }` 参数。带有 `store` 的叶子节点成功后会将输出写回黑板。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共入口，重导出节点定义、条件注册表、时段调度、编辑、校验与执行器 |
| [`src/definition.ts`](src/definition.ts) | `TREE_FORMAT`（`game-agent.tree/v1`）、`NODE_TYPES`、`TreeDefinition`、`PriorityNode`、`TaskNode`、`ROOT_PATH`、`childPath` 与 `childrenOf` |
| [`src/validate.ts`](src/validate.ts) | `validateTreeDefinition`、`TreeCatalogs` 及带节点路径的 `TreeProblem` 诊断信息 |
| [`src/conditions.ts`](src/conditions.ts) | `ConditionRegistry` 及内置 `always`、`blackboard.{exists,equals,atLeast,atLeastKey}` 断言 |
| [`src/schedule.ts`](src/schedule.ts) | 固定 UTC 偏移的 `isWithinWindows` 与 `nextWindowBoundary` 计算（支持跨午夜窗口） |
| [`src/edit.ts`](src/edit.ts) | 按路径不可变更新辅助函数：`nodeAt`、`replaceNode`、`insertChild`、`removeNode`、`listNodes` |
| [`src/runner.ts`](src/runner.ts) | 同步 `TreeRunner`、`TreeHost` 端口、`DecisionSpec`、`$blackboard` 替换与 `wakeAt` 追踪 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`packages/behavior/`](../README.zh.md) — 分组地图与认知层边界约束。
- [行为树子系统](../../../docs/subsystems/behavior-tree.zh.md) — 子系统不变量与宿主运行时接线。
- [编写行为树](../../../docs/cookbook/authoring-behavior-trees.zh.md) — 完整 JSON 示例与条件配置实操。
- [`@game-agent/contracts`](../../protocol/contracts/README.zh.md) — 节点使用的共享 `JsonObject`、`JsonValue` 与认知约定。

-----

<a id="model-experience"></a>
## 模型体验

### `DecisionNode` 与 `blackboard` 边界

#### 模型看到什么

`decision` 叶子节点通过 `TreeHost.startDecision` 发出有界 `DecisionSpec`（`purpose`、`tools`、`maxProposals`、`timeoutMs`）；下游决策引擎将该规格与按名称排序的动作 schema 及裁剪后的观测（observation）组合，而 `action` / `decision` 的 `store` 写入仅保存在运行器 `blackboard` 中，除非运行时主动暴露。

#### Token 影响

将确定性规则（`sequence`、`selector`、`condition`、`cooldown`、`schedule`）留在行为树侧执行，可避免常规 tick 触发 LLM（大语言模型）调用，并将模型调用严格限制在显式声明 `tools` 白名单和 `maxProposals` 上限的 `decision` 节点内。

#### KV Cache 影响

每个节点传递固定的 `DecisionSpec.purpose` 与已排序的 `tools` 列表，使下游决策提示词在多次 tick 间保持稳定；动态数据通过 `action` 节点内的 `$blackboard` 替换流转，不改变 `decision` 节点的前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于确定性单 tick 执行及固定偏移时段计算模型。

- **仅支持固定 UTC 偏移**：`schedule.ts` 仅接受 `±840` 范围内的整数 `utcOffsetMinutes`（见 `validate.ts`），不支持 IANA 时区数据库或夏令时切换规则。
- **换树会清空运行时状态**：调用 `TreeRunner.replaceTree()` 会保留 `blackboard` 条目，但因为节点路径（`root/0/...`）可能变化，会清空进行中的节点状态与有效 `cooldown` 计时器；已发出的指令仍由意图账本（`IntentLedger`）跟踪。
- **进程内句柄**：检查点会恢复确定性的节点状态，但进程退出时仍在运行的动作或决策句柄无法作为对象恢复。运行时会把对应未结意图留在账本中并对账，不会盲目重放。
- **单键 `$blackboard` 引用**：`resolveArgs` 仅在对象只包含唯一键 `"$blackboard"` 时展开引用；若该键尚未写入，则抛出 `MISSING_BLACKBOARD_KEY` 并使当前叶子节点失败。
- **编辑函数不做语义校验**：`edit.ts` 中的 `replaceNode`、`insertChild` 与 `removeNode` 仅递增 `version`，不运行 `validateTreeDefinition`；调用方必须在发布或执行前显式校验。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
