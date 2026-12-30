---
description: "面向运行时可观测性的结构化 TraceRecord 类型、无抛错内存/JSONL 接收器与纯过滤函数库。"
kind: "package-library"
---

# @game-agent/trace

[English](README.md) | 中文

## 概述

`@game-agent/trace` 提供结构化 `TraceRecord` 事件模型、纯函数过滤器与无抛错接收器，用于监控、调试与回放无头游戏客户端（headless game client）。网关、行为树（behavior tree）与宿主运行时可向 `TraceSink.write` 写入涵盖七类 `TraceCategory`（`tick`、`intent`、`settlement`、`ingress`、`decision`、`operator`、`fault`）的记录，而不必担心热路径抛错。调用方可选用有界 `MemoryTraceSink`、仅追加（append-only）`JsonlTraceSink`、扇出 `FanOutTraceSink` 或空丢弃 `nullTraceSink`。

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

在需要记录或筛选结构化 agent（智能体）执行事件的位置（如网关、运行时或测试工具）导入 `@game-agent/trace`。

### 何时使用

协议网关（`@game-agent/gateway`）、`@game-agent/agent-runtime`、`@game-agent/app` 与仿真测试通过本库记录确定性执行时间线，避免绑定网络导出器。本地结构化追踪使用本库；需向远端推送 OpenTelemetry 日志时改用 `@game-agent/otel`。

### 入口与调用

按 [`src/index.ts`](src/index.ts) 的导出接口创建接收器、写入 `TraceRecord` 并筛选记录：

```ts
import { MemoryTraceSink, filterTrace, type TraceRecord } from '@game-agent/trace'

const sink = new MemoryTraceSink(100)
const record: TraceRecord = {
  at: 1000,
  agentId: 'agent-1',
  category: 'tick',
  name: 'tree.tick',
  tags: ['farm'],
  detail: { status: 'running' },
}
sink.write(record)
const matches = filterTrace(sink.records(), { categories: ['tick'], tags: ['farm'] })
```

`TraceSink.write` 永不向调用方抛错；`JsonlTraceSink` 通过 `sink.failures` 统计写入失败次数，并在所有排队追加结束或失败后结算 `flush()`。

### 回放和评估单个 agent

`replayTrace` 按时间戳排序，同一时刻保留输入顺序。`firstTraceDifference` 返回两份回放在时间戳或保留字段上的首个差异，全部相同时返回 `undefined`。这两个函数只读追踪记录，不发送游戏指令。

```ts
import { evaluateTrace, firstTraceDifference, replayTrace } from '@game-agent/trace'

const timeline = replayTrace(records, 'agent-1')
const report = evaluateTrace(records, 'agent-1')
const difference = firstTraceDifference(expectedRecords, records, 'agent-1')
```

回放仅保留已知生命周期事件名、标识符和度量值。投影会丢弃玩家正文、模型解释、参数及诊断文本。原始接收器仍按调用方提交的内容写入。请保持标识符不含正文，并在写入源头排除敏感信息。

将原始记录按写入顺序传给 `evaluateTrace`。迟到结算携带的游戏时间可能早于本地接收回执的时间。即使展示时间线的排序不同，评估仍按运行时实际观察到状态变化的顺序处理。旧日志如果没有 `runtime.started` 标记，请按运行批次分开分析，以免错误匹配重复使用的调度编号。

| 指标 | 解读 |
|---|---|
| `decisions` | 受限请求单独计数。延迟显示样本量、均值和最大值。用量仅汇总已报告的 token 数。没有样本时对应值为 `null`。 |
| `preemptions` | 从任务挂起到同一 `tickId` 内更高优先级的同级任务启动或恢复。运行时重启会清除尚未匹配的挂起记录。无法唯一关联或时钟倒退的记录计入 `unmatched`。 |
| `actions` | 按 `intentId` 关联回执、结算和查询结果。已受理指令转为 `in-doubt` 后计入 `accepted` 和 `inDoubt`，从 `pending` 中移除。后续确认的结果会替代存疑状态。冲突终态单独统计。 |
| `goals` | 按 `goalId` 和可选的 `actorRef` 关联目标。中间步骤的 `goal.progress` 次数计入 `progress`。出现 `goal.uncertain` 时，目标从 `open` 转入 `uncertain`，直到取得新进展或收到最终结果。履约率为完成数除以已配对的完成数与失败数之和。分母为零时返回 `null`。 |
| `resources` | 每个已派发意图只累计一次目录声明成本，包括游戏拒绝或结果存疑的派发。实际扣费需由游戏确认，未声明成本计入 `missingCosts`。 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节介绍接收器容量淘汰、串行 JSONL 落盘与过滤条件语义；调用契约见[使用本包](#use-this-package)。

### 设计思路

`MemoryTraceSink` 将记录追加到有界数组，在长度超过 `capacity` 时移除最旧元素，`records()` 返回浅拷贝数组。`JsonlTraceSink` 通过内部 Promise 链（`pending`）串行化写文件，先 `mkdir(..., { recursive: true })` 创建目录再追加 `${JSON.stringify(record)}\n`；任何文件错误都会被捕获并递增 `failureCount`，不会导致 `flush()` 拒绝。`FanOutTraceSink` 按顺序向多个目标接收器转发记录，`nullTraceSink` 则直接丢弃。`filterTrace` 按 `agentId`、`categories`、`tags`（至少包含一个匹配标签）、`since`（`at >= since`）与 `until`（`at <= until`）筛选且不修改原记录。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`src/replay.ts`](src/replay.ts) | 单个 agent 的时间线与首次差异核对 |
| [`src/evaluation.ts`](src/evaluation.ts) | 决策、任务、目标、指令与声明成本指标 |
| [`src/index.ts`](src/index.ts) | `TraceRecord`、`TraceCategory`、各类 `TraceSink` 实现与 `filterTrace` |
| [`tests/trace.test.ts`](tests/trace.test.ts) | 验证多条件 `filterTrace` 与 `MemoryTraceSink` 有界淘汰逻辑的单元测试 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [telemetry/ 包分组](../README.zh.md) — 追踪与 OpenTelemetry 包家族总览。
- [遥测与追踪子系统](../../../docs/subsystems/telemetry.zh.md) — 结构化追踪记录与 OpenTelemetry 导出的整体分工。
- [@game-agent/contracts](../../protocol/contracts/README.zh.md) — `TraceRecord.detail` 所采用的 `JsonObject` 契约定义。
- [@game-agent/otel](../otel/README.zh.md) — 面向远端分析事件与会话日志的 kernel OTLP HTTP 服务。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `@game-agent/trace` 仅在模型上下文、提示词与工具 schema 之外记录结构化观测事件与过滤结果。

#### KV Cache 影响

本库不构造也不修改模型输入或工具定义，对 KV Cache 没有任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

基于当前源码与测试验证的限制如下：

- `MemoryTraceSink` 使用 `Array.prototype.shift()` 淘汰最旧记录，默认面向中小容量场景，而非高吞吐场景下的 O(1) 环形缓冲区。
- `JsonlTraceSink` 仅通过 `failures` 计数器记录失败次数，不提供错误回调、日志轮转或单文件体积上限控制。
- 未内置将已落盘 `.jsonl` 文件反序列化回 `TraceRecord[]` 的流式读取器或解析器。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
