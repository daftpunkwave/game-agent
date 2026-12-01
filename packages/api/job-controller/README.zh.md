---
description: "宿主后台任务远程控制器（ctx.jobController），通过 job 命名空间流式推送任务清单、聚合输出帧并受理用户终止请求。"
kind: "package-reference"
---

# @game-agent/api-job-controller

[English](README.md) | 中文

## 概述

`@game-agent/api-job-controller` 注册 `JobController`（`ctx.jobController`，`inject = ['jobs', 'typert']`），通过生成的 Typert `job` 远程命名空间（`./typert`、`./remote`）及客户端安全类型（`./types`）服务前端界面。它按会话流式推送完整任务花名册（`list`）、按时间窗聚合与字节上限封装单任务输出观测帧（`follow`），并将人工 `kill` 操作转发给 `ctx.jobs`。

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

### 何时选择

在需要向 Web 或远程客户端实时展示 `ctx.jobs` 后台任务清单、追踪长命令输出流及支持点击终止任务的宿主中挂载 `@game-agent/api-job-controller`。前端只应导入纯类型出口 `./types`。

### 最小配置

`@game-agent/api-job-controller` 在 [`src/index.ts`](src/index.ts) 中提供合并窗口与帧字节限制默认配置：

```yaml
- id: api-job-controller
  name: '@game-agent/api-job-controller'
  config:
    observeFlushMs: 100
    observeMaxFrameBytes: 65536
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `observeFlushMs` | `100` | 注册表提交变更后等待聚合再读取输出或清单的毫秒窗 |
| `observeMaxFrameBytes` | `65536` | 单帧观测输出的软字节预算（超过预算的单个大块会整体发出） |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`rows.ts` 在任务生命周期变更时推送全量列表快照，使断线重连后前端状态不会因增量漏帧而失真。`observe.ts` 与 `wake.ts` 中的 `OutputWaiter` 配合，将高频短输出合并为受 `observeMaxFrameBytes` 约束的帧流直至任务进入终态。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `JobController`（`ctx.jobController`）、`Config` 与 `list`/`follow`/`kill` 远程方法 |
| [`src/observe.ts`](src/observe.ts) | 单任务输出观测生成器（起始锚点、聚合输出与终态通知） |
| [`src/rows.ts`](src/rows.ts) | 按会话全量替换的任务清单流生成器 |
| [`src/wake.ts`](src/wake.ts) | 不丢唤醒标记的 `OutputWaiter` 与可取消合并休眠函数 `sleep` |
| [`src/types.ts`](src/types.ts) | 客户端安全的 `JobListFrame`、`JobFollowFrame` 与 `JobKillRequest`（`./types`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`api/`](../README.zh.md) — 远程网关与领域控制器包组概览。
- [`@game-agent/jobs`](../../jobs/jobs/README.zh.md) — 提供后台任务生命周期的 `ctx.jobs` 能力 seam。
- [`@game-agent/api-remote-gateway`](../remote-gateway/README.zh.md) — 向客户端承载 `follow` 与 `list` 流的远程网关。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/api-job-controller` 仅向前端界面流式推送后台任务状态与日志输出，不介入模型提示词或工具列表。

#### KV Cache 影响

本控制器只服务外部前端远程订阅与终止请求，对模型 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

流式观测能力依赖后台任务注册表及软字节帧预算约定：

- 必须同时组合 `ctx.jobs` 与 `ctx.typert`；未挂载具体任务后端时任务清单始终为空或不可用。
- `observeMaxFrameBytes` 属于软性阈值：当上游产出单块大于该预算的完整输出块时，会整体发送而非中途撕裂切块。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
