---
description: "宿主级持久化定时提醒服务（ctx.schedule）：跨会话管理定时任务，支持 RFC 5545 rrule 规则、投递历史留存与 @Remote 接口。"
kind: "package-reference"
---

# @game-agent/schedule

[English](README.md) | 中文

## 概述

`@game-agent/schedule` 提供 `ctx.schedule`（`ScheduleService`）插件，实现宿主级的持久化提醒与定时任务投递。任务持久化存储在 `ctx.storageDomain`（`scheduleDomain`）中，支持 RFC 5545 `rrule` 及历史兼容定时格式（`after`、`at`、`every`、`daily`、`weekly`、`cron`），并支持投递至现有 `session`、首次创建后复用的 `new_once` 会话，或每次新建的 `new` 会话。当定时任务需要独立于单个会话长期存活，或为 `@game-agent/tool-schedule` 与远程界面提供支持时，选用本包。停机期间错过的触发仅补投递最近一次，且 `new`/`new_once` 目标依赖 `ctx.sessionController`。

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

在宿主根部随 `agents`、`sessions`、`storageDomain` 与 `sessionPersistence` 一并挂载 `@game-agent/schedule`，即可对外提供 `ctx.schedule` 及其 `@Remote` 方法。

### 适用场景

当定时任务归属宿主部署实例、需要在会话关闭或进程重启后继续保留并支持跨会话检索时，选用 `@game-agent/schedule`。如需向模型暴露基于 `ctx.schedule` 的工具，请同时挂载 [`@game-agent/tool-schedule`](../tool-schedule/README.zh.md)。

### 最小配置

在 Kernel YAML 中挂载 `@game-agent/schedule`，可按需配置投递历史保留与新会话投递间隔：

```yaml
- id: schedule
  name: '@game-agent/schedule'
  config:
    deliveryHistoryDays: 30
    deliveryHistoryRecords: 200
    newSessionIntervalSeconds: 60
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `deliveryHistoryDays` | `number` | `30` | 每次投递确认时裁剪保留的天数窗口（`1`–`3650`；`lastDelivery` 始终保留） |
| `deliveryHistoryRecords` | `number` | `200` | 每个任务最多保留的投递记录条数（`1`–`10000`） |
| `newSessionIntervalSeconds` | `number` | `60` | 每次创建新会话的 `new` 目标任务相邻两次投递的最小间隔秒数（`60`–`604800`） |

`ScheduleService`、`Config` 与 `@Remote` 约定见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明持久化存储、串行化变更与定时器投递机制；配置方式见[使用本包](#use-this-package)。

### 设计概念

`ScheduleService` 通过 `ctx.storageDomain` 打开 `scheduleDomain`，并借助 FIFO Promise 链（`serialize()`）串行化所有创建、编辑、删除与投递确认写操作。单定时器 `ScheduleRuntime` 遍历活跃任务计算下次唤醒时间（受 `MAX_TIMER_DELAY_MS` 上限约束），对同一 `session` 的到期周期任务按规则合批投递，并通过 `schedule/resolve-agent` 瀑布流事件或可选的 `ctx.sessionController` 恢复目标 agent。当任务被外部会话创建、编辑或删除时，服务会向除操作方外的关联存活会话注入 `[SCHEDULE CHANGE]` 通知、派发 `schedule/changed`，并挂接 `workspace/session-activity` 与 `workspace/session-stop` 钩子以在会话归档停止时清除其活跃定时任务。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `ScheduleService`（`ctx.schedule`）、`Config`、`@Remote` 端点与归档钩子 |
| [`src/runtime.ts`](src/runtime.ts) | `ScheduleRuntime` 单定时器调度器、投递间隔控制与 agent 激活 |
| [`src/domain.ts`](src/domain.ts) | `rrule` 与兼容定时规则解析、触发时刻计算及提醒文本封装 |
| [`src/storage.ts`](src/storage.ts) | `scheduleDomain` 与 `scheduleTaskSchema` 持久化表定义 |
| [`src/delivery-history.ts`](src/delivery-history.ts) | 受保留策略约束的投递历史追加与游标分页 |
| [`src/update.ts`](src/update.ts) | 构造与更新定时记录的 `createScheduleRecord()` 与 `updateScheduleRecord()` |
| [`src/types.ts`](src/types.ts) | `ScheduleRecord`、`ScheduleCatalogEntry`、`ScheduleEditRequest` 与 `schedule/changed` |
| [`src/client.ts`](src/client.ts) | 浏览器端安全重导出 `./types.ts` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/schedule/`](../README.zh.md) — 定时调度分组总览。
- [`@game-agent/tool-schedule`](../tool-schedule/README.zh.md) — 面向模型的工具（`schedule_create`、`schedule_list`、`schedule_view`、`schedule_edit`）。
- [`@game-agent/storage-domain`](../../storage/storage-domain/README.zh.md) — 底层持久化领域存储服务。
- [`@game-agent/session`](../../core/session/README.zh.md) — 接收定时提醒消息与变更通知的会话日志。

-----

<a id="model-experience"></a>
## 模型体验

### 定时提醒投递与 `[SCHEDULE CHANGE]` 通知

#### 模型看到什么

定时任务触发时，`ScheduleRuntime` 向目标会话投递一条经 `renderReminderFraming()` 或 `renderRecurringReminderBatchFraming()` 封装的 `user/message`（`source: { kind: 'schedule' }`）。当关联任务在当前会话之外被创建、修改或删除时，`ScheduleService` 会注入一条 `[SCHEDULE CHANGE]` 通知，并将 `schedule_title_json` 明确标为非可信展示内容。

#### Token 影响

每次投递追加一条封装后的提醒消息（同一 `session` 的同批周期任务合并为一条消息）；跨会话修改则注入一条紧凑的 `[SCHEDULE CHANGE]` 通知，且不会单独触发新轮次。

#### KV Cache 影响

空闲会话在任务实际触发或 `[SCHEDULE CHANGE]` 随下一步注入前不会产生上下文变动，系统提示词前缀全程保持不变。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了仅补最新一次、会话创建依赖与 subagent 隔离边界：

- **停机后仅补投最新一次触发**：停机期间或 `session` / `new_once` 目标前次执行尚未结束时错过的触发会被折叠，仅投递最近一次已过期触发。
- **新建目标依赖 `ctx.sessionController`**：若宿主未提供 `sessionController` 服务，创建或启用 `new` / `new_once` 目标会以 `invalid_rule` 失败。
- **subagent 会话禁止作为投递目标**：指向 `delegationDepth > 0` 的存活或已存储会话时，会以 `subagent_session` 拒绝。
- **最小 60 秒调度间隔**：固定间隔（`every`）与 `new` 目标投递受限于至少 `MIN_EVERY_INTERVAL_SECONDS`（`60` 秒），且 `RRULE` 不支持 `SECONDLY` 频率并限制 `COUNT <= 1000`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
