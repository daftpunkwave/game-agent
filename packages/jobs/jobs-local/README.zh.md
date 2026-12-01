---
description: "在进程内存中实现 ctx.jobs 的 LocalJobRegistry，具备有界 UTF-8 输出环、拉取泵、归属者并发上限与作用域事件中心。"
kind: "package-reference"
---

# @game-agent/jobs-local

[English](README.md) | 中文

## 概述

`@game-agent/jobs-local` 在进程内存中实现 `ctx.jobs`（`LocalJobRegistry`）。它强制按归属者限制并发任务数（`maxConcurrentJobsPerOwner`，默认 `10`），使用有界 UTF-8 `OutputRing` 缓冲任务输出（运行期上限 `retainBytes` 默认 `256 KiB`，结算后上限 `settledRetainBytes` 默认 `16 KiB`），按 `pumpPollMs`（`150` ms）轮询拉取源并在结算前执行终态排空，以及通过 `ScopedLayers`（`JobEventHub`）隔离事件路由。记录生命周期可长于产生方或控制器 fiber，并在 agent 或服务释放时统一清理。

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

将 `@game-agent/jobs-local` 与 `@game-agent/tool-jobs` 一同挂载（`@game-agent/base` 以 `id: jobs` 挂载）以提供 `ctx.jobs`。

### 何时选用

每当后台 Shell 命令或进程内 subagent 需要在同一宿主机运行时进程内使用 `ctx.jobs` 时选用 `@game-agent/jobs-local`。仅当后台任务需要跨独立宿主机进程持久化或协同调度时才需替换。

### 最小配置

四个 `Config` 字段均为正整数且带有默认值：

```yaml
- id: jobs
  name: '@game-agent/jobs-local'
  config:
    maxConcurrentJobsPerOwner: 10
    retainBytes: 262144
    settledRetainBytes: 16384
    pumpPollMs: 150
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `maxConcurrentJobsPerOwner` | `number` | `10` | 每个归属者（或共享无归属桶）最多同时持有的 `running` + `stopping` 任务数，超出抛出 `JOB_LIMIT_REACHED`。 |
| `retainBytes` | `number` | `262144`（256 KiB） | 运行期单任务输出环的 UTF-8 字节上限，超出后淘汰最旧分片。 |
| `settledRetainBytes` | `number` | `16384`（16 KiB） | 任务结算后的保留字节上限（模型游标尚未消费的字节会保留至首次终态 `read()` 之后再裁剪）。 |
| `pumpPollMs` | `number` | `150` | `JobOutputSource` 拉取源的轮询间隔（毫秒）。 |

内部实现见 [`src/index.ts`](src/index.ts)、[`src/ring.ts`](src/ring.ts)、[`src/pump.ts`](src/pump.ts) 与 [`src/events.ts`](src/events.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **绝对偏移 `OutputRing`**：[`src/ring.ts`](src/ring.ts) 在单调递增的 `total` 字节偏移上追加 UTF-8 分片，按 UTF-8 码点边界安全裁剪头部，并在读取请求落入已淘汰区间时标记 `gapBefore: true` / `lossy: true`。结算时未读字节会先保留，待模型首次终态 `read()` 后再裁剪至 `settledRetainBytes`。
- **拉取源泵**：[`src/pump.ts`](src/pump.ts) 按 `pumpPollMs` 轮询 `JobOutputSource` 读取器，在结算前串行执行最后一次排空以防丢字节，并独立于分片淘汰保存各源最新的 `spillPaths`。
- **作用域控制器与事件隔离**：`ScopedLayers`（`@game-agent/scope`）确保 `attachController()` 与 `{ owners: 'scope' }` 订阅按 agent 预设组合隔离，[`src/events.ts`](src/events.ts) 通过 `ctx.logger.warn` 隔离监听器异常。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `LocalJobRegistry` 服务、`Config` 模式、`TASK_WAIT_TIMEOUT`、归属权检查与释放清理 |
| [`src/ring.ts`](src/ring.ts) | `OutputRing` 有界 UTF-8 分片缓冲区（绝对字节偏移不变） |
| [`src/pump.ts`](src/pump.ts) | `startPump()` 轮询拉取源并执行结算前最终排空 |
| [`src/events.ts`](src/events.ts) | `JobLayer` 与 `JobEventHub` 作用域过滤事件分发器 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [后台任务分组概览](../README.zh.md) — 对比 `jobs-local`、`jobs` 与 `tool-jobs`。
- [`@game-agent/jobs`](../jobs/README.zh.md) — `JobRegistry` 约定、`JobError` 错误码与 `./view` 类型。
- [`@game-agent/tool-jobs`](../tool-jobs/README.zh.md) — 挂载控制器并暴露 `job_output`、`job_list` 与 `job_kill`。
- [`@game-agent/scope`](../../core/scope/README.zh.md) — 提供用于隔离控制器与 `{ owners: 'scope' }` 监听器的 `ScopedLayers`。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-jobs`、`@game-agent/tool-bash` 与 `@game-agent/tool-pwsh`，`retainBytes`、`settledRetainBytes` 与 `maxConcurrentJobsPerOwner` 决定了多少缓存输出可被读取以及何时因 `JOB_LIMIT_REACHED` 提示模型用 `job_kill` 清理空闲任务。

#### KV Cache 影响

自身无直接影响；`@game-agent/jobs-local` 不注册系统提示词或工具模式。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/index.ts`](src/index.ts) 与 [`src/ring.ts`](src/ring.ts) 中核实：

- 所有任务元数据与 `OutputRing` 缓冲均纯内存保存，进程退出或服务释放（`cause: 'teardown'`）后即消失。
- 每个归属者（或共享无归属桶）受固定上限 `maxConcurrentJobsPerOwner`（默认 `10`）限制，超出 `running` + `stopping` 上限时以 `JOB_LIMIT_REACHED` 拒绝新任务。
- 拉取源按 `pumpPollMs`（默认 `150` ms）周期轮询，直到任务结算前才执行最终排空。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
