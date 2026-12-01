---
description: "向 ctx.sessionProjections 注册全日志 turnOutline 投影的插件，生成有界对话轮次导航大纲。"
kind: "package-reference"
---

# @game-agent/session-turn-outline

[English](README.md) | 中文

## 概述

`@game-agent/session-turn-outline` 通过 `inject = ['sessionProjections']` 向 [`ctx.sessionProjections`](../session-projection/README.zh.md) 注册 `turnOutline` 投影单元（`turnOutlineProjectionDefinition`）。它折叠全日志中的 `turn/start` 边界、首条人类提问预览以及最终助手响应摘要，令 UI 无需拉取全量历史消息即可渲染跨轮次快速跳转大纲。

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

当对话或调试界面需要侧边大纲栏跳转到尚未翻页加载的历史轮次时，挂载 `@game-agent/session-turn-outline`（已包含在 `@game-agent/base` 中）。前端客户端仅应从 `./client` 或 `./types` 导入纯类型。

### 最小配置

`@game-agent/session-turn-outline` 在 [`src/index.ts`](src/index.ts) 中导出函数插件 `name`、`inject` 与 `apply`，无须插件配置（`config: {}`）：

```yaml
- id: session-turn-outline
  name: '@game-agent/session-turn-outline'
  config: {}
```

`turnOutlineProjectionDefinition` 实现见 [`src/projection.ts`](src/projection.ts)，`TurnOutlineEntry` 与 `TurnOutlineState` 定义见 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

与 `session-stats` 相同，本包将 `turnOutline` 键值声明隔离在纯类型 `./types` 与 `./client` 出口中，保证客户端构建零服务端依赖。归约器随日志推进记录每一轮的 `{ turn, seq }` 锚点及有界提示词与回复摘要，方便断点直接恢复导航树。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 函数插件入口（`name = 'session-turn-outline'`），注册 `turnOutlineProjectionDefinition` |
| [`src/projection.ts`](src/projection.ts) | 折叠 `turn/start` 与有界预览文本的 `turnOutlineProjectionDefinition` |
| [`src/types.ts`](src/types.ts) 与 [`src/client.ts`](src/client.ts) | 纯类型 `TurnOutlineEntry` 与 `TurnOutlineState`（`./types`、`./client`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话持久化与投影包组概览。
- [`@game-agent/session-projection`](../session-projection/README.zh.md) — 托管 `turnOutline` 投影状态的注册表。
- [`@game-agent/session-stats`](../session-stats/README.zh.md) — 同类全日志统计与耗时投影插件。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/session-turn-outline` 仅服务于人类界面轮次导航，不向模型提交提示词或工具。

#### KV Cache 影响

本插件不修改模型请求负载或历史消息，对 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

大纲索引依赖投影宿主且仅保存截断后预览：

- 必须同时挂载 `@game-agent/session-projection`（`ctx.sessionProjections`）。
- 为保持投影快照轻量，人类提示词与回复均会按固定预览长度截断（`projection.ts`），不重复存放完整正文。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
