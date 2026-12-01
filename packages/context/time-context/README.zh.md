---
description: "按 refreshIntervalMs 节流与浏览器时区感应注入持久化墙钟及耗时上下文的可选插件。"
kind: "package-reference"
---

# @game-agent/time-context

[English](README.md) | 中文

## 概述

`@game-agent/time-context` 在满足触发条件的模型请求前向会话历史追加一条持久化、标注来源的时间阅读消息（`'time-context'`）。通过结合会话投影状态（`lastMessageTime`、`lastInjectionTime`、`browserTimeZones`）、可配节流间隔 `refreshIntervalMs`（默认 10 分钟）及 `@game-agent/util-time` 格式化器，在提供时间感知的同时避免频繁破坏连续工具调用间的 KV Cache 命中率。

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

当 agent（智能体）运行长周期会话或具备定时调度/时效敏感任务，需要模型感知当前墙钟时间及上轮经过时长，同时不愿因每步注入时间戳而击穿前缀缓存时，启用 `@game-agent/time-context`。

### 最小配置

`@game-agent/time-context` 声明 `inject = ['agents', 'sessionProjections']`，并在 [`src/index.ts`](src/index.ts) 中提供以下配置字段：

```yaml
- id: time-context
  name: '@game-agent/time-context'
  config:
    timeZone: UTC
    refreshIntervalMs: 600000
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `timeZone` | 宿主机默认时区 | 当开启轮次未上报唯一浏览器时区时使用的兜底展示时区 |
| `refreshIntervalMs` | `600000`（10 分钟） | 同会话内相邻两次持久化时间注入的最小间隔毫秒数（`0` 表示每个符合条件步骤均注入） |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

插件通过注册会话投影（`timeContextStateSchema`）持久追踪最近模型可见事件时间与上次 `'time-context'` 注入时间。请求前检查时，仅当距离上次注入超出 `refreshIntervalMs` 或轮次边界产生新的有效浏览器时区变化（`deriveBrowserTimeZoneContext`），才生成一条包含格式化当地时间（`timestamp.ts`）与紧凑经过时长（`formatDuration`）的用户消息，使高频连续工具步完全透传。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件 `apply`（`name = 'time-context'`）、`Config`、投影状态模式与耗时格式化 |
| [`src/request-zone.ts`](src/request-zone.ts) | 浏览器时区推导与上下文文本渲染（`deriveBrowserTimeZoneContext`、`renderBrowserTimeZoneContext`） |
| [`src/timestamp.ts`](src/timestamp.ts) | 区域稳定的墙钟时间戳格式化器（`createTimestampFormatter`、`formatTimestamp`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`context/`](../README.zh.md) — 动态模型上下文插件包组概览。
- [`@game-agent/agent`](../../core/agent/README.zh.md) — 驱动请求前上下文注入扩展点的 agent 注册表与接口。
- [`@game-agent/util-time`](../../util/time/README.zh.md) — 时长拆解与时区解析工具库。

-----

<a id="model-experience"></a>
## 模型体验

### 步前持久化时间消息（`time-context`）

#### 模型看到什么

在达到注入间隔或时区上下文初始化的步骤前，模型会在历史序列末尾看到一条简短的用户角色消息，写明当前墙钟时间、所处时区与自上一条可见消息以来经过的时长。

#### Token 影响

每次触发仅增加约 15-30 token 的单行文本，且默认每 10 分钟（`refreshIntervalMs`）至多出现一次，而非每个工具步都注入。

#### KV Cache 影响

时间读取作为仅追加的持久化历史消息记录而非插入系统提示词前缀，因此在节流窗口内的连续多步推理均能稳定复用既有 KV Cache。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

时间注入依赖宿主机或客户端时钟与投影状态：

- 若宿主机系统时钟在两轮之间向后回调，`formatDuration` 会将负时长安全钳位为 `0s`。
- 依赖 `ctx.agents` 与 `ctx.sessionProjections`；独立游戏客户端运行时（`@game-agent/agent-runtime`）另行通过注入的 `Clock` 端口获取时间。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
