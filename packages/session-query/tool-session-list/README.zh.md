---
description: "基于头部与投影缓存元数据注册只读 list_workspace 与 list_session 模型工具的可选插件。"
kind: "package-reference"
---

# @game-agent/tool-session-list

[English](README.md) | 中文

## 概述

`@game-agent/tool-session-list` 向模型注册两个并发安全的只读工具——`list_workspace` 与 `list_session`，使 agent（智能体）无需激活冷会话或读取完整事件日志即可浏览已注册工作区与非 subagent 会话。`list_workspace` 按注册顺序分页返回 `ctx.workspaceRegistry.list()`；`list_session` 支持按 `workspace_id` 与 `archived` 过滤，并按最近人工提示时间或创建时间倒序排列。冷会话缺少缓存投影时直接返回 `title: null`，不会触发磁盘日志扫描。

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

当需要模型在进程内轻量发现工作区 ID 与历史主会话时，挂载 `@game-agent/tool-session-list`。

### 何时选用

当运行时已挂载 `tools`、`sessions`、`sessionQuery`、`workspaceRegistry` 与 `sessionProjections` 且需要分页元数据列表时，选用 `@game-agent/tool-session-list`。若部署要求会话跨工作区隔离隐藏，或需要基于消息正文的全文检索，则不应选用本插件。

### 最小配置

本插件导出 `name = 'tool-session-list'` 与 `inject = ['tools', 'sessions', 'sessionQuery', 'workspaceRegistry', 'sessionProjections']`，无 `Config` 配置项：

```yaml
- id: tool-session-list
  name: '@game-agent/tool-session-list'
```

分页默认值（`DEFAULT_PAGE_LIMIT = 20`、`MAX_PAGE_LIMIT = 100`）与实现定义于 [`src/list.ts`](src/list.ts) 及 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明 `list_workspace` 与 `list_session` 如何在不唤醒冷日志的前提下读取元数据；工具挂载与分页默认配置见[使用本包](#use-this-package)。

### 设计思路

`resolvePage` 在读取任何注册表前先用 `ToolArgsError` 校验 `limit`（`1..100`，默认 `20`）与 `offset`（`>= 0`，默认 `0`）。`listWorkspaces` 直接切片 `ctx.workspaceRegistry.list()` 并映射 `{ workspace_id, title, path, created_at, updated_at }`。`listSessions` 在指定 `workspace_id` 时调用 `workspace.getSessionHeaders()`（未注册时抛出 `ToolArgsError`），未指定时枚举 `ctx.sessionQuery.listSessions(signal)`。随后跳过 `header.origin === 'subagent'`，按 `ctx.workspaceRegistry.archivedSessionIds` 与 `archived ?? false` 匹配归档状态；对活体会话通过 `ctx.sessionProjections` 与 `ctx.sessionQuery.getListMetadata` 读取标题和 `lastPromptAt`，对冷会话则读取可选 `ctx.get('sessionProjectionCache')`（`cachedSnapshot` / `cachedPredecessorTitle`），最后按 `Math.max(header.createdAt, lastPromptAt ?? 0)` 降序及 `session_id` 码元升序排列并输出 ISO 8601 时间戳。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口，向 `ctx.tools` 注册 `list_workspace` 与 `list_session` |
| [`src/list.ts`](src/list.ts) | `resolvePage`、`listWorkspaces`、`listSessions` 与缓存/活体元数据查询 |
| [`locale/en.json`](locale/en.json) | 英文插件元信息标题与描述 |
| [`locale/zh.json`](locale/zh.json) | 中文插件元信息标题与描述 |
| [`tests/tool-session-list.spec.ts`](tests/tool-session-list.spec.ts) | 验证分页、工作区筛选、排除 subagent 与冷缓存读取的工具测试 |
| [`tests/fixtures/session-list-seed.ts`](tests/fixtures/session-list-seed.ts) | 工作区与会话前置测试数据构建器 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [session-query/ 包分组](../README.zh.md) — 会话检索与列表包家族总览。
- [@game-agent/session-query](../session-query/README.zh.md) — `list_session` 依赖的 `listSessions` 与 `getListMetadata` 契约。
- [@game-agent/workspace](../../workspace/workspace/README.zh.md) — 提供 `ctx.workspaceRegistry` 工作区归属与归档状态的包。
- [@game-agent/session-projection-cache](../../session/session-projection-cache/README.zh.md) — 为冷会话提供缓存 `title` 与 `sessionListMetadata` 的包。

-----

<a id="model-experience"></a>
## 模型体验

### `list_workspace`

#### 模型看到什么

模型会看到一个并发安全工具，接受 `{ limit?, offset? }`（`limit` 范围 1–100，默认 20；`offset` 默认 0），返回 `{ workspace_id, title, path, created_at, updated_at }` JSON 对象数组。

#### Token 影响

工具定义增加约 90 个 token；每个返回的工作区条目增加约 45–65 个 token，总量受 `limit` 限制。

#### KV Cache 影响

在 `ctx.tools` 上注册静态工具 schema；保持该插件稳定挂载可维持跨轮次工具定义前缀的 KV Cache 命中。

### `list_session`

#### 模型看到什么

模型会看到一个并发安全工具，接受 `{ workspace_id?, archived?, limit?, offset? }`，返回非 subagent 会话的 `{ session_id, title, created_at, updated_at }` JSON 数组（无缓存标题时 `title` 为 `null`）。

#### Token 影响

工具定义增加约 140 个 token；每个返回的会话条目约占 35–55 个 token，总量受 `limit`（默认 20，最大 100）约束。

#### KV Cache 影响

在 `ctx.tools` 上注册静态工具 schema；挂载或卸载本插件会改变工具定义前缀，正常调用仅在对话历史尾部追加受限长度的 JSON 工具结果。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

基于当前源码与测试验证的限制如下：

- `list_session` 固定过滤 `header.origin === 'subagent'` 的子会话，且不提供消息正文全文检索或单个事件检查参数。
- 冷会话的 `title` 与 `lastPromptAt` 完全依赖 `sessionProjectionCache`；未命中缓存时仅返回 `title: null` 并将 `updated_at` 回退为 `created_at`，不会回源读取完整持久化日志。
- `limit` 上限固定为 `MAX_PAGE_LIMIT`（`100`），且需在内存中先收集全部匹配头部再排序切片 `offset`/`limit`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
