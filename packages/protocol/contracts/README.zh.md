---
description: "游戏与 agent 间的共享协议词汇表、TransportAdapter 端口、裁剪后认知层类型与轻量 JSON Schema 子集校验器。"
kind: "package-library"
---

# @game-agent/contracts

[English](README.md) | 中文

## 概述

`@game-agent/contracts` 定义游戏传输层与 agent（智能体）共用的类型。`TransportAdapter` 提供动作描述、回执、原始事件和快照。行为树（behavior tree）与决策引擎使用裁剪后的 `Observation`、`AgentEvent` 和 `ActionFeedback` 数据。本包无需外部依赖即可校验动作元数据和一组 JSON Schema 子集。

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

使用 `TransportAdapter` 连接游戏，用 `ActionSpec` 描述指令，用 `validateJson` 检查指令参数。在发现动作时，使用 `parseActionMetadata` 校验动作元数据。

### 入口用法

为游戏传输实现 `TransportAdapter` 接口，或使用 `validateJson` 对照 `JsonObjectSchema` 校验候选指令参数。完整导出见 [`src/index.ts`](src/index.ts)。

```ts
import { validateJson, type ActionSemantics, type ActionSpec, type JsonObject } from '@game-agent/contracts'

const spec: ActionSpec = {
  name: 'harvest',
  description: 'Harvest a mature plot',
  parameters: { type: 'object', properties: { plot: { type: 'integer', minimum: 1 } }, required: ['plot'], additionalProperties: false },
  consumesResources: false,
}

const violations = validateJson(spec.parameters, { plot: 0 } as JsonObject)
// [{ path: '$.plot', message: 'must be >= 1' }]
```

输入值符合约束时，`validateJson` 返回空数组。否则返回 `JsonViolation` 列表，每项的 `path` 默认从 `'$'` 开始，`message` 说明违规原因。

### 报告可见范围变化

`RawSnapshot.mode` 为 `full`（默认值）时替换整个可见世界。`patch` 按顶层字段整体替换，包括嵌套对象。未提供的字段保留原时间戳。`removed: [{ view, field }]` 显式移除字段，即使同一次读取也提供了该字段。JSON 的 `null` 是一个值。`takenAt`、事件时间和过期策略应使用同一时钟。

适配器可以配套实现 `exportEventCheckpoint` 和 `restoreEventCheckpoint`。游标应绑定单个账号，服务端无法提供连续历史时报告 `gap: true`。运行时完成对账与刷新后，适配器通过 `acknowledgeEventGap` 清除标记。共享适配器未配置状态查询端点时设置 `canQueryCommand: false`。仅在接收方玩家可见时，才通过 `PlayerText.speakerRef` 提供稳定的公开身份。

### 描述动作语义

游戏可在 `ActionSpec.semantics` 中提供静态的 `ActionSemantics` 对象。所有字段均可省略。视图、字段、资源、分组和事件的名称由游戏定义。

```ts
const semantics = {
  preconditions: [{ view: 'panel', field: 'ready', op: 'eq', value: true }],
  costs: [{ resource: 'units', amount: 1 }],
  effects: [{ view: 'panel', field: 'count', op: 'delta', value: 1 }],
  expectedDurationMs: 500, exclusiveGroup: 'slot',
  completion: 'deferred', completionEvents: ['task.finished'],
} satisfies ActionSemantics
```

[网关](../gateway/README.zh.md) 对可见字段逐项检查 `preconditions`，支持严格相等（`eq`）和数值比较（`gte`、`lte`）。同一 agent 的动作若共享 `exclusiveGroup`，则同一时间只能有一个动作占用该组。

规划时，`costs` 列出非负的资源消耗量。`effects` 中的每一项预测字段的新值（`set`）或数值变化量（`delta`）。游戏还可提供 `expectedDurationMs`、`completion` 模式（`immediate`、`deferred` 或 `either`）及可能出现的 `completionEvents`。只有 `ActionFeedback` 中的 `succeeded` 状态能确认动作成功。若反馈包含 `origin`，可据此识别从 1 开始计数的轮次和调用序号。若已记录意图，`intentId` 可关联对应的账本条目。

在 MCP 动作发现阶段，`tools/list` 通过 `_meta[MCP_ACTION_META_KEY]`（`game-agent/action`）传递 `{ semantics, consumesResources, tags? }`。未提供该键的工具仍然有效。若提供了该键，`parseActionMetadata` 会拒绝未知字段和格式错误的值。

### 协调共享动作成本

`ResourceCoordinator` 是供多个 NPC 运行时共享动作成本的可选端口。出站网关会在发送意图前预留归一化后的 `ActionSemantics.costs`，在意图未决期间续租，只有 `ActionFeedback.state` 为 `succeeded` 时提交，在确认失败或发送前拒绝时释放。协调器实现负责原子性和令牌隔离。该契约不规定资源名称、游戏经济或存储技术。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

`game.ts` 描述传输层负载。`agent.ts` 定义通过可见性检查后传给认知层的数据，包括动作状态和允许查看的结果字段。`json.ts` 校验参数 schema，动作发现元数据由单独的解析器处理。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 导出契约类型、协议常量和校验器 |
| [`src/action-semantics.ts`](src/action-semantics.ts) | `ActionSemantics`、`ActionMetadata`、`MCP_ACTION_META_KEY` 和 `parseActionMetadata` |
| [`src/json.ts`](src/json.ts) | `JsonValue`、`JsonObject`、`JsonSchema`、`JsonObjectSchema`、`isJsonObject` 与 `validateJson` |
| [`src/game.ts`](src/game.ts) | `TransportAdapter` 端口、`GameIntent`、`CommandReceipt`、`CommandStatus`、`RawGameEvent`、`RawSnapshot`、`ActionSpec` |
| [`src/agent.ts`](src/agent.ts) | `UntrustedText`、`AgentEvent`、`Observation`、`ProposalOrigin` 和 `ActionFeedback` |
| [`src/resource-coordination.ts`](src/resource-coordination.ts) | `ResourceCoordinator`、预留请求、隔离令牌和可用量视图 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`packages/protocol/`](../README.zh.md) — 四个边界包的分包概览。
- [协议网关子系统](../../../docs/subsystems/protocol.zh.md) — 网关、收件箱与账本如何使用这些类型。
- [`@game-agent/gateway`](../gateway/README.zh.md) — 在出站阶段执行 `validateJson`，并在入站阶段将原始负载转为 `AgentEvent` 与 `Observation`。
- [`@game-agent/transport-mcp`](../../transport/transport-mcp/README.zh.md) — `TransportAdapter` 的 MCP 适配器实现。

-----

<a id="model-experience"></a>
## 模型体验

本包定义可见观测、玩家消息、动作描述和反馈的数据结构。决策运行时负责将这些数据整理成模型输入。

#### KV Cache 影响

本包对 KV Cache 无直接影响；保持 `ActionSpec` schema 稳定有助于下游网关与决策引擎复用提示词工具前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制来源于刻意精简的 schema 校验器与静态类型边界设计。

- **仅支持极简 JSON Schema 子集**：`validateJson` 只校验 `type`、`enum`、`minimum`、`maximum`、`items`、`properties`、`required` 与 `additionalProperties`；`oneOf`、`anyOf`、`pattern`、`minLength` 与 `$ref` 等关键字会被按设计忽略。
- **可见性**由 `@game-agent/gateway` 的过滤机制保障。仅靠类型声明无法阻止原始传输数据进入认知层。
- **要求有限数值**：`type: 'number'` 与 `'integer'` 会拒绝非有限数（`NaN`、`Infinity`），以符合 JSON 序列化限制。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
