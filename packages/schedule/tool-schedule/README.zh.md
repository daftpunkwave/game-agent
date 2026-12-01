---
description: "面向模型的定时调度工具插件（tool-schedule）：基于宿主 ctx.schedule 注册 schedule_create、schedule_list、schedule_view 与 schedule_edit。"
kind: "package-reference"
---

# @game-agent/tool-schedule

[English](README.md) | 中文

## 概述

`@game-agent/tool-schedule` 是一个 Kernel 插件（`name = 'tool-schedule'`），向 `ctx.tools` 注册 `schedule_create`、`schedule_list`、`schedule_view` 与 `schedule_edit` 四个工具，并在 `ctx.systemPrompt` 中注册 `tool:schedule` 授权指引段落。工具挂载于 agent 或预设作用域中，并在宿主 `ctx.schedule` 就绪后激活。当需要让顶层 agent 使用 RFC 5545 `rrule` 表达式创建、查看、暂停、恢复或删除宿主级定时任务时，选用本包。委派的 subagent 调用会在执行期被拒绝（`subagent_session`），且 `schedule_list` 与 `schedule_view` 属于并发安全只读工具。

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

在 agent 或预设作用域中随 `@game-agent/tools`、`@game-agent/system-prompt` 与宿主 `@game-agent/schedule` 服务一并挂载 `@game-agent/tool-schedule`。

### 适用场景

当顶层模型需要通过工具创建或管理宿主级定时提醒时，选用 `@game-agent/tool-schedule`。若部署未挂载 `ctx.schedule`，本插件会自动保持静默而不注册工具。

### 最小配置

在 Kernel YAML 中挂载 `@game-agent/tool-schedule`（无 `Config` 配置项）：

```yaml
- id: tool-schedule
  name: '@game-agent/tool-schedule'
```

[`src/index.ts`](src/index.ts) 注册的工具如下：

| 工具名 | 并发安全 | 用途 |
|---|---|---|
| `schedule_create` | 否 | 按 `title`、`prompt`、`rrule`（`DTSTART` + `RRULE`）与 `target`（`this_session`、`new_once` 或 `new`）创建任务 |
| `schedule_list` | 是 | 按 `active`、`limit`（`1`–`500`）与 `offset` 分页列出宿主级任务 |
| `schedule_view` | 是 | 按 `id` 查看单个任务（返回任务详情或 `schedule_not_found`） |
| `schedule_edit` | 否 | 更新（`title`、`prompt`、`rrule`、`target`、`active`）或删除任务，支持 `expectedUpdatedAt` 乐观并发检查 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明作用域绑定、模型返回结构裁剪与错误过滤机制；使用方式见[使用本包](#use-this-package)。

### 设计概念

`apply(ctx)` 通过 `ctx.inject(['schedule'], registerScheduleTools)` 等待宿主 `ctx.schedule` 就绪。注册阶段会向 `ctx.systemPrompt` 添加动态段落 `tool:schedule`（当作用域内存在 `schedule_create` 或 `schedule_edit` 时输出 `MANAGEMENT_AUTHORIZATION`），并读取一次 `ctx.schedule.deliveryLimits().newSessionIntervalSeconds` 以将 `new` 目标最小间隔写入 `schedule_create` 的参数描述。每次工具调用均经过 `runForCaller()` 校验存活 `exec.agent` 并拒绝委派 subagent（`delegationDepthOf(agent) > 0` 时返回 `subagent_session`）。`modelTask()` 会剥离宿主内部字段（`involvedSessionIds`、`createdAt`、`executionActive`、`deliveryFloorEndsAt`）并调用 `formatScheduleLocalTime()` 补充 `scheduledAtLocal`。未声明的异常统一收敛为 `internal_error`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、`apply()`、`tool:schedule` 提示词段落、工具 schema 与 `runForCaller()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/schedule/`](../README.zh.md) — 定时调度分组总览。
- [`@game-agent/schedule`](../schedule/README.zh.md) — 底层 `ctx.schedule` 服务、存储与定时器运行时。
- [`@game-agent/tools`](../../core/tools/README.zh.md) — `ToolsService` 工具注册与并发调度。
- [`@game-agent/system-prompt`](../../core/system-prompt/README.zh.md) — `tool:schedule` 系统提示词段落注册表。

-----

<a id="model-experience"></a>
## 模型体验

### `schedule_create`、`schedule_list`、`schedule_view`、`schedule_edit` 与 `tool:schedule`

#### 模型看到什么

模型会看到 `tool:schedule` 授权规则（仅在用户明确请求时创建或修改任务）、四个工具的 JSON Schema（含 RFC 5545 `rrule` 子集规范与 `this_session`/`new_once`/`new` 目标说明），以及紧凑的 JSON 返回值（含 `scheduledAt` 与 `scheduledAtLocal` 的 `ModelTask`、分页列表或 `{ code, message }` 错误对象）。

#### Token 影响

详尽的 `RRULE_HELP` 与 `target` 参数说明会在工具启用时占用一定 schema token，而工具输出剥离了宿主内部记账数组以保持紧凑。

#### KV Cache 影响

在作用域存活期间，工具 schema 与 `tool:schedule` 段落保持静态不变，可在多轮对话间复用 KV Cache 前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了 subagent 隔离、宿主全局可见性与 RFC 5545 子集边界：

- **委派 subagent 无法调用**：即便预设中挂载了本插件，只要 `delegationDepthOf(agent) > 0`，`runForCaller` 都会直接返回 `subagent_session`。
- **任务跨会话宿主全局可见**：`schedule_list`、`schedule_view` 与 `schedule_edit` 按任务 `id` 作用于宿主全部任务，不仅限于当前会话创建的任务。
- **未提供投递历史分页工具**：模型可通过 `schedule_view` 或 `schedule_list` 查看任务的 `lastDelivery`，完整分页历史 `history()` 仅作为 `ScheduleService` / `@Remote` 接口暴露。
- **依赖宿主 `ctx.schedule` 才会激活**：当宿主未挂载 `schedule` 服务时，`apply()` 不会注册任何工具。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
