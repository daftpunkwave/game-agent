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
import { ConditionRegistry, TreeRunner, validateTreeDefinition, type TreeHost } from '@game-agent/behavior-tree'

const validation = validateTreeDefinition(rawTree, { conditions: conditions.names() })
if (!validation.ok) {
  throw new Error(validation.problems.map((p) => `${p.path}: ${p.message}`).join('\n'))
}

const runner = new TreeRunner(validation.tree, host, ConditionRegistry.withBuiltins())
const result = runner.tick() // { status: 'running' | 'success' | 'failure', visited, wakeAt? }
```

遇到非法输入时，`validateTreeDefinition` 返回包含所有节点路径错误（`root/0/...`）的 `{ ok: false, problems }` 而不抛出异常；`TreeRunner.tick()` 捕获断言或 `TreeHost` 启动抛错，并将其转为叶子失败状态通过 `onLeaf` 回调上报。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

`TreeRunner` 每次 `tick()` 从 `root` 同步求值 11 种节点类型（`sequence`、`selector`、`parallel`、`inverter`、`cooldown`、`schedule`、`condition`、`action`、`decision`、`wait-event`、`set`）。耗时较长的 `action` 与 `decision` 叶子节点通过 `TreeHost.startAction` / `TreeHost.startDecision` 发起异步操作，将不透明句柄保存在按路径索引的 `states` 映射中，并在后续 tick 中通过 `TreeHost.handleStatus` 轮询进度。`schedule`、`cooldown` 与 `wait-event` 节点会调用 `noteWake`，使 `TickResult.wakeAt` 精确返回最早的时间驱动状态变更点，避免忙轮询。`action` 参数中的 `{ "$blackboard": "key" }` 占位符会从持久化的 `blackboard`（黑板）映射展开（该映射在 `replaceTree` 后保留，而运行中节点状态与冷却时间会清空），`store` 字段则把结算结果写回 `blackboard`。`edit.ts` 基于 `root/<index>/...` 路径执行不可变更新并递增 `tree.version`，语义校验交由 `validateTreeDefinition` 完成。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共入口，重导出节点定义、条件注册表、时段调度、编辑、校验与执行器 |
| [`src/definition.ts`](src/definition.ts) | `TREE_FORMAT`（`game-agent.tree/v1`）、11 种 `NODE_TYPES`、`TreeDefinition`、`ROOT_PATH`、`childPath` 与 `childrenOf` |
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
- **单键 `$blackboard` 引用**：`resolveArgs` 仅在对象只包含唯一键 `"$blackboard"` 时展开引用；若该键尚未写入，则抛出 `MISSING_BLACKBOARD_KEY` 并使当前叶子节点失败。
- **编辑函数不做语义校验**：`edit.ts` 中的 `replaceNode`、`insertChild` 与 `removeNode` 仅递增 `version`，不运行 `validateTreeDefinition`；调用方必须在发布或执行前显式校验。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
