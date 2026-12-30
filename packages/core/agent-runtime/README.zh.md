---
description: "无头单 agent 游戏运行时库（@game-agent/agent-runtime）：串联 TransportAdapter、入站/出站网关、EventInbox、IntentLedger、TreeRunner 与 DecisionEngine。"
kind: "package-library"
---

# @game-agent/agent-runtime

[English](README.md) | 中文

## 概述

`@game-agent/agent-runtime` 通过 `TransportAdapter` 在真实或模拟游戏中运行一个无头游戏客户端。`AgentRuntime` 管理连接、裁剪观测、推进行为树（behavior tree）并跟踪指令直至结算。每个 NPC 在通用 `AgentLoop` 中拥有独立的 `Agent` 和 `Session`。规则分支无需调用模型，配置了模型的 `decision` 节点会请求有界提案。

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

模拟与测试可直接驱动 `AgentRuntime`。在同一进程中调度多个 NPC 时，可使用 [`GameAgentHost`](../../boot/app/README.zh.md)。两条路径采用相同的可见性与配额策略。

### 入口点

传入 `AgentRuntimeOptions` 构造 `AgentRuntime`，依次调用 `start()`、`step()` 与 `settle()`。完整约定见 [`src/index.ts`](src/index.ts) 与 [`src/runtime.ts`](src/runtime.ts)。

```ts
import { AgentRuntime } from '@game-agent/agent-runtime'

const runtime = new AgentRuntime(options)
await runtime.start()
const step = await runtime.step()
await runtime.settle()
await runtime.stop()
```

`step()` 返回 `{ status: 'success' | 'failure' | 'running', wakeAt? }`，`status()` 则返回涵盖连接状态、未决意图数、收件箱计数、决策次数与累计 token 用量的 `AgentStatus` 快照。

`start()` 成功后，可通过 `runtime.agent` 访问该 NPC 的 `Agent`，通过 `runtime.agent.session` 查看轮次历史。`stop()` 取消进行中的决策并释放会话。独立运行时还会释放自己创建的 `ProposalHost`。若通过构造函数的第二个参数传入共享宿主，请在其所有运行时停止后释放该宿主。

### 共享计划并隔离各自的观测

在 `options` 和 `reviewerOptions` 中分别提供经过认证的连接、可见性策略和行为树。以下示例中的动作名、参数、视图与事件都由游戏定义。

```ts
import { AgentRuntime, DecisionBudget, GoalBoard, InMemoryCheckpointStore } from '@game-agent/agent-runtime'

const goals = new GoalBoard(
  [{ agentId: 'a', role: 'sender' }, { agentId: 'b', role: 'reviewer' }],
  [
    { id: 'send', title: 'Send one item', owner: 'a', actorRef: 'ref-7', horizon: 'short',
      steps: [{ action: 'submit', args: { recipient: 'ref-7', count: 1 } }] },
    { id: 'check', title: 'Verify receipt', owner: 'b', horizon: 'medium',
      dependsOn: ['send'], steps: [{ action: 'verify', args: {} }] },
  ],
)
const checkpoint = new InMemoryCheckpointStore()
const realm = new DecisionBudget({ maxConcurrent: 4 })
const sender = new AgentRuntime({
  ...options, agentId: 'a', goals, checkpoint, budgets: [realm],
  decisionBudget: { dailyCalls: 50, minIntervalMs: 1_000 },
  world: { fields: [
    { view: 'unit', field: 'powered', ttlMs: 5_000, invalidateOn: ['offline'], rememberMs: 20_000 },
  ] },
})
const reviewer = new AgentRuntime({ ...reviewerOptions, agentId: 'b', goals, checkpoint, budgets: [realm] })
```

启动两个客户端后分别步进。目标板只展示当前成员的任务，按 `profile.goals` 中的权重排序。行为树可读取黑板中的 `plan` 或 `goal.<id>.state`、`.progress`、`.weight` 和 `.next`。游戏提供依赖图和确切步骤。只要某个动作名受目标板管理，执行者和参数就必须与就绪步骤匹配。其他动作仍经过常规网关检查。

只有已确认的成功结果才能推进目标。交付尚未结算或状态存疑时，目标板会阻止再次尝试。`send` 完成后，目标板唤醒复核者，`check` 进入就绪状态。同一进程内共享一块目标板。各成员分别保存自己的进度，使用跨成员依赖前应先加载所有相关成员。

### 区分当前事实和记忆

调用 `runtime.knowledge.inspect('unit', 'powered')`。已知事实包含值、来源和观测时间。字段缺失、被移除、过期或因事件失效后变为未知。只有配置了 `rememberMs` 的字段才会保留旧值，保留期和 `historyLimit` 条数上限同时生效，默认最多 32 条。快照时间、事件时间和运行时钟应使用同一时间基准。网关在实际发送前再次核验当前事实。

仅对游戏签发的公开身份启用 `visibility.events[kind].exposeSpeakerRef`。改名后相同引用仍然有效。宿主规则可通过 `runtime.social.setTrust` 调整已知角色的信任值，也可通过 `runtime.social.remember` 记录有时限的转述或推断。两类集合各保留最多 `socialCapacity` 条，默认 128 条。决策分别读取最近至多 16 条。转述不会写入当前观测。

### 限制模型调用与故障恢复

`decisionBudget` 仅作用于本 NPC。通过 `budgets` 复用 `DecisionBudget` 实例，可约束游戏、区服或子树。一次尝试须满足所有适用的限额。等待、失败和被中断的尝试也会计次。每日 token 和预估费用依据模型返回的输入输出用量，在下一次请求前检查。单次已获准请求可能越过阈值。按用量计费的预算默认只允许一个并发请求，用量缺失时暂停至下一个 UTC 自然日。选择节点可转入规则分支。

`retainedTurns` 限制新建内存会话保留的已结束轮数。默认保留完整会话日志。账本、社会关系证据和动作反馈独立于会话窗口。

内存存储支持进程内替换实例。跨进程恢复需注入单写者 `CheckpointStore` 或使用 [CLI 文件选项](../../../apps/cli/README.zh.md)。检查点包含指令参数、账本结果、确定性的行为树进度和本地黑板值，应作为账号私有数据保管。运行时在派发前写入一次，收到回执后另行保存。若进程在两次写入之间退出，即便传输端尚未收到指令，恢复时也会把交付标为存疑。

恢复时保持角色、传输、可见性规则、记账单位、目标定义和行为树身份一致。运行时重新获取当前观测。保存的行为树 id、版本和定义签名都一致时，确定性的树进度会继续执行。进行中的动作和模型句柄只存在于当前进程，未结意图仍由账本保护，恢复不会盲目重发。行为树身份发生变化时，只丢弃不兼容的树进度，账本、收件箱、世界证据、配额、目标和关系仍会恢复。检查点保存收件箱、适配器支持的游标、未结意图、本地配额和决策用量、动作证据、明确允许保留的历史、关系和分配给本角色的进度。共享预算实例和未结束的模型轮次只在当前进程内有效。`save()` 强制写入。空闲步进跳过未变化的检查点。

### 抢占和恢复任务

通过 [`priority` 和 `task`](../../behavior/behavior-tree/README.zh.md) 配置有限的并发执行名额。所有候选任务的准入检查都在本轮任务执行前读取黑板。刷新观测时，快照中消失的字段会从黑板移除。局部变量应避开 `<view>.<field>` 镜像键。tick 轨迹通过 `task.started`、`task.suspended`、`task.resumed`、`task.success` 和 `task.failure` 记录任务路径与优先级。

每个叶子节点都有独立的取消信号。模型调用或未发送的动作被打断后，恢复时可以重新执行。网关在新任务启动前释放预占。决策中只要有一条指令进入传输层，运行时就会保留原句柄，将尚未发送的提案标记为 `CANCELLED`，任务恢复时读取已有结果。并发任务共享同一个串行的模型会话。行为树身份一致时，确定性的任务进度会随检查点保留。进程内句柄不会跨重启，未结意图在收到结算或对账结果前仍由账本保护。

### 跟踪动作结果

`runtime.recentActions` 返回近期规则动作和模型提案的独立快照，包括被拒绝的请求。每条意图只保留最新状态，按更新时间从早到晚排列。`recentActionLimit` 接受非负整数，默认为 `16`。设为 `0` 时不展示这段历史，运行时仍跟踪未结指令。

对于模型提案，`origin` 将会话轮次和调用序号关联到记账时生成的 `intentId`。配置[结果可见范围](../../protocol/gateway/README.zh.md)时，回执和状态查询使用 `VisibilityPolicy.actionResults`，结算事件使用 `VisibilityPolicy.events`。默认反馈不包含原始结果字段、拒绝原因文本或传输诊断信息。

只要批次中还有 `accepted` 指令，或仍可查询超期指令的状态，`decision` 节点就保持 `running`。等待结束后，至少一条指令进入 `succeeded`，批次才算成功。成功输出包含成功数量和裁剪后的 `results`。若传输适配器不支持 `queryCommand`，超期指令按未成功处理。账本仍可接收匹配的迟到事件并更新反馈，已结束的节点不会重新启动。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明 `AgentRuntime` 如何协调网关、行为树与决策引擎；公共用法见[使用本包](#use-this-package)。

### 设计概念

`AgentRuntime` 内部持有 `IntentLedger`（默认 `graceMs` 为 `30_000`、`graceRatio` 为 `0.2`、`defaultSettleMs` 为 `600_000`）、`EventInbox`（默认 `capacity: 1_000`、`dedupeWindow: 5_000`）、`IngressGateway`、`EgressGateway` 与 `TreeRunner`。`start()` 时连接传输层、将动作目录加载至 `EgressGateway`、订阅原始事件（有新事件入箱时触发唤醒回调）并获取首份裁剪后 `Observation`。每次 `step()` 依次在存在 `transport.poll` 时拉取事件、通过 `transport.queryCommand` 对账超期意图、按需刷新 `Observation` 并将 `<view>.<field>` 同步到 `runner.blackboard`，最后推进 `runner.tick()`。动作与决策句柄在 `inflight` 集合中异步运行，并由 `TreeRunner` 轮询 `handleStatus()` 获取结果。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共入口，重导出 `AgentRuntime`、`AgentRuntimeOptions`、`StepResult` 与 `AgentStatus` |
| [`src/runtime.ts`](src/runtime.ts) | `AgentRuntime` 生命周期（`start`、`step`、`settle`、`stop`、`replaceTree`、`status`）与 `TreeHost` 桥接 |
| [`src/action-feedback.ts`](src/action-feedback.ts) | 即使未结动作移出近期历史，仍保持其与句柄的关联 |
| [`src/world.ts`](src/world.ts) | 到期、失效、历史和黑板镜像 |
| [`src/social.ts`](src/social.ts) | 稳定身份、信任、转述与推断 |
| [`src/goals.ts`](src/goals.ts) | 分配步骤、检查依赖与确认履约 |
| [`src/budget.ts`](src/budget.ts) | 模型准入和成本跟踪 |
| [`src/checkpoint.ts`](src/checkpoint.ts) | 恢复格式和内存存储 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/core/`](../README.zh.md) — 核心编排与循环包分组总览。
- [核心编排子系统](../../../docs/subsystems/core.zh.md) — `AgentRuntime.step` 架构及关联包分工。
- [`@game-agent/agent-loop`](../agent-loop/README.zh.md) — 每个 NPC 的会话与提案轮次。
- [`@game-agent/decision`](../decision/README.zh.md) — 为 `decision` 叶子节点组装游戏提示词并校验提案。
- [`@game-agent/gateway`](../../protocol/gateway/README.zh.md) — 执行可见性裁剪与配额检查的单一入站/出站网关。
- [`@game-agent/behavior-tree`](../../behavior/behavior-tree/README.zh.md) — 由 `AgentRuntime` 驱动的 `TreeRunner` 与 `TreeHost` 约定。

-----

<a id="model-experience"></a>
## 模型体验

每次决策使用当前裁剪后的 `Observation`、`EventInbox` 中最近的至多 `recentEventLimit` 条事件（默认 `20` 条）、`recentActions`，以及从 `EgressGateway.actions()` 选出的节点允许动作的语义和当前可用性。NPC 会话记录每轮内容，模型提供方只收到当前请求。

#### KV Cache 影响

无直接影响；`AgentRuntime` 将提示词组装与工具排序委托给 `DecisionEngine` 与 `EgressGateway`，自身黑板与句柄状态不直接进入模型上下文。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制旨在保障认知隔离与指令安全边界：

- **禁止直接执行 Node I/O**：`pnpm check:boundaries` 禁止 `@game-agent/agent-runtime` 引入文件系统、网络或子进程模块，所有外部交互必须经注入端口完成。
- **发送结果存疑的指令**在 `transport.send` 抛错后会在 `IntentLedger` 中保持 `in-doubt`（状态存疑）。这类指令不计入成功数，运行时不会自动重发。
- **`decision` 节点依赖显式注入 `DecisionEngine`**：若未传入 `options.decision`，任何行为树 `decision` 叶子节点都会立即失败。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
