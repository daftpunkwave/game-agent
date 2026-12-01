---
description: "抽象 ctx.jobs JobRegistry Service Definition、按会话隔离的任务生命周期约定、有界输出环读取与客户端安全 ./view 类型。"
kind: "package-reference"
---

# @game-agent/jobs

[English](README.md) | 中文

## 概述

`@game-agent/jobs` 定义了抽象的 `JobRegistry` 内核服务（`ctx.jobs`），将后台任务产生方（`@game-agent/tool-bash`、`@game-agent/tool-pwsh`、subagent）与注册表存储及模型任务控制工具（`@game-agent/tool-jobs`）解耦。它规定了按会话隔离的访问接口（`start`、`list`、`get`、`read`、`readAt`、`kill`、`wait`、`remove`）、控制器准入检查（`attachController`）、带 `awaited` 标记的先胜结算语义、`JOB_ERROR_CODES`、工作区归档准入检查以及客户端安全的 `./view` 投影类型。直接实例化 `JobRegistry` 会抛错；运行时应挂载 `@game-agent/jobs-local`。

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

在向 `ctx.jobs` 启动后台任务、订阅 `ctx.jobs.events` 或从 `@game-agent/jobs/view` 导入客户端安全 `JobView` 类型时依赖 `@game-agent/jobs`。

### 何时选用

在任意产生方或读取后台任务的 UI/控制器中作为共享 seam 使用 `@game-agent/jobs`。运行时 profile 必须挂载 `@game-agent/jobs-local`（而不能直接挂载 `@game-agent/jobs`）；若直接构造 `JobRegistry`，构造函数会主动抛出错误。

### 最小配置

`@game-agent/jobs` 导出抽象 `Service` 子类（`super(ctx, 'jobs')`），不带插件 `Config`。UI 与线缆层消费方导入无宿主依赖的叶子入口：

```ts
import type { JobView, JobStatus, JobChunk } from '@game-agent/jobs/view'
import { JobError, type JobId } from '@game-agent/jobs'
```

完整约定见 [`src/index.ts`](src/index.ts)、[`src/types.ts`](src/types.ts)、[`src/view.ts`](src/view.ts) 与 [`src/error.ts`](src/error.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **控制器准入与作用域事件**：`start()` 要求归属者作用域下存在已挂载的 `attachController()`，否则以 `JOB_CONTROLLER_UNAVAILABLE` 拒绝，防止产生无法收集或停止的孤儿后台任务。
- **按会话鉴权与双模式读取**：所有读取、等待、终止与移除调用都会校验 `caller` 与归属会话（跨会话抛出 `JOB_FOREIGN_SESSION`）。`read()` 推进模型消费游标并在结算后返回一次 `result`，而 `readAt(id, from)` 在绝对字节偏移上执行非消费式读取。
- **归档准入与客户端安全叶模块**：[`src/archive-admission.ts`](src/archive-admission.ts) 向 `ctx.workspace` 注册 `'job'` 族检查，在会话归档前检查运行中任务并在确认归档时终止它们；[`src/view.ts`](src/view.ts) 不依赖任何 Host 包，供浏览器与 RPC 线缆层直接导入。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `JobRegistry` 抽象服务、`Context.jobs` 类型扩展与防直接实例化守卫 |
| [`src/types.ts`](src/types.ts) | `JobSpec`、`JobHandle`、`JobHooks`、`JobRead`、`JobOutputRead`、`JobEvent` 与 `JobKindMap` |
| [`src/view.ts`](src/view.ts) | `./view` 叶模块，导出 `JobView`、`JobStatus`、`JobKind`、`JobChannel` 与 `JobChunk` |
| [`src/brand.ts`](src/brand.ts) | 品牌化 `JobId` 类型与构造函数 |
| [`src/error.ts`](src/error.ts) | `JOB_ERROR_CODES`（6 个错误码）与 `JobError` 错误类 |
| [`src/archive-admission.ts`](src/archive-admission.ts) | `installJobArchiveAdmission()`，集成存活会话任务与 `@game-agent/workspace` 归档检查 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [后台任务分组概览](../README.zh.md) — 对比抽象 seam、本地注册表与任务工具。
- [`@game-agent/jobs-local`](../jobs-local/README.zh.md) — `JobRegistry` 的内存实现。
- [`@game-agent/tool-jobs`](../tool-jobs/README.zh.md) — 挂载必需控制器并暴露 `job_output` / `job_list` / `job_kill`。
- [`@game-agent/workspace`](../../workspace/workspace/README.zh.md) — 在会话归档检查中消费 `installJobArchiveAdmission()`。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-jobs`、`@game-agent/tool-bash` 与 `@game-agent/tool-pwsh`，`JobView`、`JobError` 与消费式 `read()` 游标语义决定了返回给模型的任务状态、增量输出与错误文本。

#### KV Cache 影响

自身无直接影响；`@game-agent/jobs` 不注册系统提示词或工具模式。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/index.ts`](src/index.ts) 与 [`src/error.ts`](src/error.ts) 中核实：

- 不能作为插件行直接挂载；除非由 `@game-agent/jobs-local` 等具体提供方继承，否则 `new JobRegistry()` 会直接抛错。
- 若归属者作用域内未挂载控制器（`@game-agent/tool-jobs`），`start()` 会以 `JOB_CONTROLLER_UNAVAILABLE` 失败。
- 任务记录与输出环绑定活跃会话生命周期；已结算记录会保留在内存中，直到归属者/服务销毁或显式调用 `remove()`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
