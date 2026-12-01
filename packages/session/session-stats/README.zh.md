---
description: "向 ctx.sessionProjections 注册全日志 sessionStats 投影的插件，累计轮次、步骤数与 LLM/工具墙钟耗时。"
kind: "package-reference"
---

# @game-agent/session-stats

[English](README.md) | 中文

## 概述

`@game-agent/session-stats` 通过 `inject = ['sessionProjections']` 向 [`ctx.sessionProjections`](../session-projection/README.zh.md) 注册 `sessionStats` 投影单元（`sessionStatsProjectionDefinition`）。它从会话边界事件、内嵌流时间戳、工具调用配对及完整助手消息中增量折叠总轮次数、步数以及 LLM、工具、首 token 与解码耗时，并通过 `./types` 与 `./client` 向前端提供纯类型定义。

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

当用户界面或会话概览需要展示单次对话的累计轮次/步数以及模型推理、工具执行与首 token 响应耗时时，挂载 `@game-agent/session-stats`（已包含在 `@game-agent/base` 中）。前端客户端仅从 `./client` 或 `./types` 导入投影类型。

### 最小配置

`@game-agent/session-stats` 在 [`src/index.ts`](src/index.ts) 中导出函数插件 `name`、`inject` 与 `apply`，无配置字段（`config: {}`）：

```yaml
- id: session-stats
  name: '@game-agent/session-stats'
  config: {}
```

折叠归约细节见 [`src/projection.ts`](src/projection.ts)，`SessionStatsProjection` 键值定义见 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

通过将 `SessionStatsProjection` 键声明独立在纯类型模块 `./types`（并经 `client.ts` 重导出给客户端聚合面），前端界面无需引入服务端 Zod 校验或 LLM 分片辅助函数即可安全读取统计快照。归约逻辑以 `step/end` 与内嵌流记录时间戳为基准，确保重放一致。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 函数插件入口（`name = 'session-stats'`），注册 `sessionStatsProjectionDefinition` |
| [`src/projection.ts`](src/projection.ts) | 实现轮次、步数与各类墙钟耗时折叠的 `sessionStatsProjectionDefinition` |
| [`src/types.ts`](src/types.ts) 与 [`src/client.ts`](src/client.ts) | 纯类型 `SessionStatsProjection` 声明与客户端导出（`./types`、`./client`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话持久化与投影包组概览。
- [`@game-agent/session-projection`](../session-projection/README.zh.md) — 托管 `sessionStats` 投影的注册表服务。
- [`@game-agent/token-meter`](../../llm/token-meter/README.zh.md) — 同类追踪 token 用量与上下文占用的计量投影插件。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/session-stats` 仅从持久日志中汇总只读的耗时与轮次指标，不改变模型提示词或工具列表。

#### KV Cache 影响

本插件仅向界面投影已发生事件的统计数值，对模型前缀及 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

统计完整度受限于会话边界事件记录与投影宿主挂载：

- 运行时必须挂载 `@game-agent/session-projection`（`ctx.sessionProjections`）。
- 耗时统计依赖持久化记录中的 `step/*` 与 `AssistantStreamRecord` 时间戳，异常中断尚未闭合的步进在恢复前仅反映已落盘阶段的时间。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
