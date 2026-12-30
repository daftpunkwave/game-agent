---
description: "有界 AI 决策引擎库（@game-agent/decision）：组装前缀缓存友好的提示词、每次决策仅调用一次 ModelAdapter 并按 JSON Schema 校验提案。"
kind: "package-library"
---

# @game-agent/decision

[English](README.md) | 中文

## 概述

`@game-agent/decision` 为行为树（behavior tree）准备有界决策，并校验返回的提案。`DecisionEngine` 构建稳定的提示词，将 `ModelAdapter` 接入通用 agent loop（智能体循环），并校验工具名称、参数与 `maxProposals`。`AgentRuntime` 通过游戏网关发送通过校验的指令。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

### 适用场景

当需要为 `AgentRuntime` 配置有界 AI 决策节点，或在隔离模型厂商 SDK 的前提下实现与测试 `ModelAdapter` 时，使用 `@game-agent/decision`。本包为纯认知库，不包含微内核插件入口。

### 入口点

传入 `ModelAdapter`（如 `ScriptedModelAdapter`）与稳定的 `gameRules` 构建 `DecisionEngine`。将其传给 `AgentRuntime`，即可在多次决策间复用 NPC 的会话。单独调用 `decide(request, signal)` 会为一个轮次创建临时会话，结束后释放。完整类型见 [`src/index.ts`](src/index.ts)、[`src/engine.ts`](src/engine.ts) 与 [`src/model.ts`](src/model.ts)。

```ts
import { DecisionEngine, ScriptedModelAdapter } from '@game-agent/decision'

const model = new ScriptedModelAdapter(() => ({ text: 'Wait this tick.', toolCalls: [], malformedCalls: [] }))
const engine = new DecisionEngine({ model, gameRules: 'Play conservatively.' })
const result = await engine.decide(request)
```

单次接口 `decide()` 保留原有返回结构，包括 `{ kind: 'proposed', proposals, rejected, rationale, usage? }`、`{ kind: 'abstained', rejected, rationale, usage? }` 和 `{ kind: 'failed', reason }`。复用已有会话时，`decideIn()` 还会为每个提案及拒绝项附上 `origin`，并为拒绝项附上 `code`。来源包含会话轮次和从 1 开始的调用序号，可区分同一动作的多次调用。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明 `DecisionEngine` 如何构建请求并校验模型提案；公共约定见[使用本包](#use-this-package)。

### 设计概念

`DecisionEngine.buildRequest()` 将 `BASE_RULES` 和 `gameRules` 放入系统前缀，按名称排序工具，并将动态游戏状态写入用户消息。`decideIn(session, request, signal)` 确认会话归属 `request.agentId` 后，通过 [`ProposalSession`](../agent-loop/README.zh.md) 提交一个轮次。超时限制涵盖该会话内的排队时间和模型调用时间。引擎按提供的 `ActionSpec` 和 `maxProposals` 逐项校验提案，将不合规的调用及拒绝原因写入 `rejected`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共入口，重导出 `DecisionEngine`、`BASE_RULES`、`ModelAdapter` 与 `ScriptedModelAdapter` |
| [`src/engine.ts`](src/engine.ts) | `DecisionEngine`、`DecisionRequest`、`DecisionResult`、`Proposal` 与 `RejectedProposal` |
| [`src/model.ts`](src/model.ts) | `ModelAdapter` 端口、`ModelRequest`、`ModelResponse`、`ModelUsage` 与 `ScriptedModelAdapter` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/core/`](../README.zh.md) — 运行时与循环包分组总览。
- [有界决策子系统](../../../docs/subsystems/decision.zh.md) — 设计约定与仓库内置 `ModelAdapter` 实现。
- [`@game-agent/agent-runtime`](../agent-runtime/README.zh.md) — 调用 `DecisionEngine` 并将合规提案送入 `EgressGateway` 的消费方。
- [`@game-agent/model-openai-compatible`](../../llm/model-openai-compatible/README.zh.md) — 生产级 OpenAI 兼容协议 `ModelAdapter` 实现。

-----

<a id="model-experience"></a>
## 模型体验

### `DecisionEngine.buildRequest`

#### 模型看到什么

`ModelRequest` 包含由 `BASE_RULES` 和 `gameRules` 组成的 `system`、排序后的 `ModelToolSpec[]` schema，以及列出目标、可选人格、裁剪后的 `Observation.views`、近期事件、独立玩家消息和 `maxProposals` 的 `user` 消息。动作部分描述本轮提供的工具、预期效果和当前可用性。可选输入 `recentActions` 将裁剪后的 `ActionFeedback` 作为非可信数据传入。只有 `succeeded` 能确认动作成功。结算事件可通过 `settledIntentId` 关联对应动作。

#### Token 影响

每次决策请求一个轮次。`maxOutputTokens` 默认为 `1024`。运行时通过 `VisibilityPolicy`、`recentEventLimit` 和 `recentActionLimit` 限制输入。单独调用时，调用方负责裁剪数据并限制输入量。

#### KV Cache 影响

`system` 中的 `BASE_RULES` + `gameRules` 与经 `compareCodeUnits` 排序的 `tools` 在相同节点工具集下跨步保持不变，最大化服务端提示词前缀 KV Cache 命中率，同时将易变观测留在 `user` 末尾。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了单次有界决策约定：

- **每次决策仅调用一次模型**：`DecisionEngine.decide` 不会在单步内执行多轮工具回传循环；后续步骤留待下一轮 `AgentRuntime.step()` 推进。
- **不直接执行指令或 Node I/O**：`DecisionEngine` 仅负责校验提案，从不直接执行动作或引入厂商 SDK；所有获准提案仍须经过 `EgressGateway`。
- **按返回顺序截断 `maxProposals`**：超出 `request.maxProposals` 的合法提案会按模型返回顺序直接拒绝，而不做重排序。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
