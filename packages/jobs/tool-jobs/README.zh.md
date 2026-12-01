---
description: "基于 ctx.jobs 的面向模型 job_output、job_list 与 job_kill 工具，负责挂载任务控制器并在会话内投递完成通知。"
kind: "package-reference"
---

# @game-agent/tool-jobs

[English](README.md) | 中文

## 概述

`@game-agent/tool-jobs` 挂载必需的任务控制器（`ctx.jobs.attachController('tool-jobs')`），注册 `job_output`、`job_list` 与 `job_kill`，并向归属 agent（智能体）会话投递尚未收集的后台任务完成通知。当任务在无人等待时结算，它会向忙碌归属者的收件箱注入通知或唤醒空闲归属者（`completionDelivery: 'wakeup'`，可选受 `maxConsecutiveWakes` 限制）；若输出符合 `inlineOutputBytes`（`2048`）则内联携带，否则提示调用 `job_output`。若模型提前调用 `job_output` 读取，待投递的重复通知会被自动撤回。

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

每当 agent 可以启动或管理后台任务时，将 `@game-agent/tool-jobs` 与 `@game-agent/jobs-local` 一同挂载（`@game-agent/base` 默认包含两者）。

### 何时选用

在将 `@game-agent/jobs-local` 与 `@game-agent/tool-bash`、`@game-agent/tool-pwsh` 或后台 subagent 配合使用的任何 profile 中都必须挂载 `@game-agent/tool-jobs`；若归属者没有已挂载的控制器，`ctx.jobs.start()` 会直接拒绝启动任务。

### 最小配置

所有 `Config` 字段均可选；省略 `maxConsecutiveWakes` 表示不限制空闲唤醒次数，设置正整数可封顶连续自唤醒链：

```yaml
- id: tool-jobs
  name: '@game-agent/tool-jobs'
  config:
    waitTimeoutMs: 30000
    maxWaitTimeoutMs: 600000
    completionDelivery: wakeup
    inlineOutputBytes: 2048
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `waitTimeoutMs` | `number` | `30000` | `job_output` 设置 `wait: true` 但省略 `timeout_ms` 时的默认等待时长（毫秒）。 |
| `maxWaitTimeoutMs` | `number` | `600000` | `job_output` 单次等待允许的最大 `timeout_ms`（`waitTimeoutMs` 不得超过此上限）。 |
| `completionDelivery` | `'wakeup' \| 'quiet'` | `'wakeup'` | `'wakeup'` 在归属者空闲时开启后续轮次；`'quiet'` 仅注入收件箱等待下次唤醒。 |
| `maxConsecutiveWakes` | `number` | `undefined`（无上限） | 连续空闲完成唤醒的轮次上限，超出后降级为 `inject()`，收到用户输入时重置。 |
| `inlineOutputBytes` | `number` | `2048` | 完成通知内联携带输出的最大 UTF-8 字节数（`0` 表示永不内联，超限则提示调用 `job_output`）。 |

Schema、通知格式化与 `finalizeContent` 裁剪见 [`src/index.ts`](src/index.ts) 与 [`src/render.ts`](src/render.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **控制器挂载与作用域投递**：`apply()` 调用 `ctx.jobs.attachController('tool-jobs')` 并在 `{ owners: 'scope' }` 过滤下订阅 `ctx.jobs.events`，使某个预设组合中的控制器绝不会拦截其他预设的 agent。
- **未等待完成通知与去重**：当任务以 `awaited: false` 结算（且非 `job_kill` 主动终止或 `cause: 'teardown'`）时，`deliverSettlement()` 在同时满足 `inlineOutputBytes` 与 `job.outputLimitBytes` 时内联输出，否则生成指向 `job_output` 的精简通知。若通知尚未落盘模型便调用了 `job_output`，工具会移除待投递消息并把暂存输出一并返回。
- **用户插话提前释放与输出上限**：阻塞式 `job_output`（`wait: true`）监听 `agent/inbox/inserted`，一旦发现用户消息进入收件箱便提前结束等待，并延迟扣留结算通知直至读取结果提交；`finalizeJobContent` 强制执行产生方指定的 `outputLimitBytes` 上限。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口（`name`、`inject`、`Config`、`apply`）、通知投递、`job_output`、`job_list` 与 `job_kill` |
| [`src/render.ts`](src/render.ts) | `PublicJobSnapshot`、`publicJob()`、`statusLine()` 与 `renderModelDelta()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [后台任务分组概览](../README.zh.md) — 展示 `tool-jobs` 与 `jobs`、`jobs-local` 的分工。
- [`@game-agent/jobs`](../jobs/README.zh.md) — `JobRegistry` 服务 seam 与 `JOB_CONTROLLER_UNAVAILABLE` 准入规则。
- [`@game-agent/jobs-local`](../jobs-local/README.zh.md) — 支撑 `ctx.jobs` 的进程内注册表。
- [`@game-agent/tool-bash`](../../shell/tool-bash/README.zh.md) — 创建后台与超时提升任务的主要 Shell 产生方。

-----

<a id="model-experience"></a>
## 模型体验

### `job_output`、`job_list`、`job_kill` 与完成通知

#### 模型看到什么

模型看到 `job_output`（`job_id`、`wait`、`timeout_ms`）、`job_list` 与 `job_kill`（`job_id`、`reason`），以及 `tool:jobs` 系统提示词段（提示不要忙轮询并在给出最终答复前收集或清理后台任务）。未收集的完成事件会作为 `user/message`（`source.kind: 'tool-jobs'`）送达，内含内联输出或 `job_output` 指引。

#### Token 影响

`inlineOutputBytes`（默认 `2048`）避免冗长后台日志直接灌入通知消息，`job_output` 则通过增量读取（`renderModelDelta`）与每产生方 `outputLimitBytes` 控制单次返回大小。

#### KV Cache 影响

`tool:jobs` 系统提示词段与三个工具 schema 在轮次间保持静态，异步完成通知按时间顺序作为用户消息追加，不破坏提示词前缀缓存。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前约束已在 [`src/index.ts`](src/index.ts) 中核实：

- 省略 `maxConsecutiveWakes` 时空闲完成唤醒没有次数上限，若模型在每次唤醒的轮次中继续启动新后台任务，可能形成持续自唤醒循环。
- `job_output` 的用户输入提前释放逻辑检查 `agent.inbox.nextStep` 中是否存在 `source.kind === 'user'` 的消息；因此任何被标记为 `source.kind: 'user'` 的插件注入消息也会提前打断 `wait: true`。
- 当 `inlineOutputBytes: 0` 或任务输出超出 `inlineOutputBytes` 时，完成通知不会携带正文，而是要求模型额外调用 `job_output` 获取输出。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
