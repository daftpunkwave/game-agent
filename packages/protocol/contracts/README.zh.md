---
description: "游戏与 agent 间的共享协议词汇表、TransportAdapter 端口、裁剪后认知层类型与轻量 JSON Schema 子集校验器。"
kind: "package-library"
---

# @game-agent/contracts

[English](README.md) | 中文

## 概述

`@game-agent/contracts` 定义了隔离原始游戏传输与 agent（智能体）认知层的共享 TypeScript 约定，并提供纯函数校验器 `validateJson`。传输适配器（adapter）实现 `TransportAdapter` 并产生 `RawGameEvent`、`RawSnapshot` 与 `CommandReceipt`，而行为树（behavior tree）与决策引擎仅消费裁剪后的 `Observation`、`AgentEvent` 与 `UntrustedText` 记录。所有工作区包均可依赖本包，而本包不依赖任何其他包。`validateJson` 仅校验已声明的 `JsonSchema` 子集；不支持的 JSON Schema 关键字会被忽略。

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

当需要实现 `TransportAdapter`、编写可见性策略或网关阶段、使用 `validateJson` 校验 `ActionSpec.parameters`，或在认知模块中消费裁剪后的 `Observation` / `AgentEvent` 数据时，应引入 `@game-agent/contracts`。本包仅导出类型与纯 schema 校验器，不包含 kernel（插件内核）插件或运行时状态。

### 入口用法

为游戏传输实现 `TransportAdapter` 接口，或使用 `validateJson` 对照 `JsonObjectSchema` 校验候选指令参数。完整导出见 [`src/index.ts`](src/index.ts)。

```ts
import { validateJson, type ActionSpec, type JsonObject } from '@game-agent/contracts'

const spec: ActionSpec = {
  name: 'harvest',
  description: 'Harvest a mature plot',
  parameters: { type: 'object', properties: { plot: { type: 'integer', minimum: 1 } }, required: ['plot'], additionalProperties: false },
  consumesResources: false,
}

const violations = validateJson(spec.parameters, { plot: 0 } as JsonObject)
// [{ path: '$.plot', message: 'must be >= 1' }]
```

输入值符合约束时，`validateJson` 返回空数组；不符合时返回以 `path`（默认 `'$'`）开头的 `{ path, message }` `JsonViolation` 列表，绝不因格式不匹配抛出异常。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

类型定义严格划分为两个信任区：`game.ts` 保存原始传输侧结构（`GameIntent`、`CommandReceipt`、`CommandStatus`、`PlayerText`、`RawGameEvent`、`RawSnapshot`、`ActionSpec`、`TransportCapabilities`、`TransportAdapter`），而 `agent.ts` 仅保存经入站网关处理后的认知结构（`UntrustedText`、`AgentEvent`、`Observation`）。`json.ts` 定义了 JSON 值类型（`JsonValue`、`JsonObject`）、`JsonSchema` 子集、`isJsonObject` 以及递归校验函数 `validateJson`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 重导出 `json.ts` 运行时辅助函数，以及 `game.ts` 和 `agent.ts` 的纯类型导出 |
| [`src/json.ts`](src/json.ts) | `JsonValue`、`JsonObject`、`JsonSchema`、`JsonObjectSchema`、`isJsonObject` 与 `validateJson` |
| [`src/game.ts`](src/game.ts) | `TransportAdapter` 端口、`GameIntent`、`CommandReceipt`、`CommandStatus`、`RawGameEvent`、`RawSnapshot`、`ActionSpec` |
| [`src/agent.ts`](src/agent.ts) | 仅供认知层消费的 `UntrustedText`、`AgentEvent` 与 `Observation` 约定 |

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

间接影响：通过 `@game-agent/gateway` 及下游决策运行时将 `Observation`、`AgentEvent`、`UntrustedText` 与 `ActionSpec` 形态具象化为模型输入；本包自身不执行任何提示词格式化。

#### KV Cache 影响

本包对 KV Cache 无直接影响；保持 `ActionSpec` schema 稳定有助于下游网关与决策引擎复用提示词工具前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制来源于刻意精简的 schema 校验器与静态类型边界设计。

- **仅支持极简 JSON Schema 子集**：`validateJson` 只校验 `type`、`enum`、`minimum`、`maximum`、`items`、`properties`、`required` 与 `additionalProperties`；`oneOf`、`anyOf`、`pattern`、`minLength` 与 `$ref` 等关键字会被按设计忽略。
- **传输隔离依赖上层保障**：`game.ts` 与 `agent.ts` 仅含编译期类型；防止原始游戏数据泄漏给认知层依赖于 `@game-agent/gateway` 流水线及 `pnpm check:boundaries` 门禁。
- **要求有限数值**：`type: 'number'` 与 `'integer'` 会拒绝非有限数（`NaN`、`Infinity`），以符合 JSON 序列化限制。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
