---
description: "基于 ctx.sessionQuery 的面向模型 session_search、session_event_search、session_trace、session_event_trace 与 session_event_read 工具，按调用方会话所在的工作区授权。"
kind: "package-reference"
---

# `@game-agent/tool-session-query`

[English](README.md) | 中文

## 概述

`@game-agent/tool-session-query` 基于 `ctx.sessionQuery` 注册五个面向模型的工具：`session_search` 查找此前的会话，`session_event_search` 检索单个会话的事件，`session_trace`、`session_event_trace` 与 `session_event_read` 分别读取会话血缘、事件关系与完整事件。除调用方自身会话外，任何目标会话的会话头都必须带有与调用方会话相同的 `cwd`；该工作区之外的会话会被略去，或只以脱敏标记出现。需要让 agent（智能体）回顾所在工作区的既往工作时，选用本包。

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

在已提供 `ctx.tools`、`ctx.systemPrompt`、`ctx.sessionQuery` 与 `ctx.agents` 的 agent 组成中挂载本插件。两个检索工具需要启用了全文检索的 `ctx.sessionQuery` 提供方，例如把 `openAt` 设为 `'startup'` 或 `'first-search'` 的 [`@game-agent/session-query-sqlite`](../../session-query/session-query-sqlite/README.zh.md)。

### 适用场景

需要让模型查找并引用同一工作区的既往会话、追溯其父会话与子会话，或读取精确的事件数据时，选用 `@game-agent/tool-session-query`。[`@game-agent/experimental-session-search`](../session-search/README.zh.md) 以 profile 层的形式把本插件与内存 SQLite 索引一起挂载。若只需按会话头列出工作区与会话、不需要全文检索，请改用 [`@game-agent/tool-session-list`](../../session-query/tool-session-list/README.zh.md)。

### 最小配置

```yaml
- id: tool-session-query
  name: '@game-agent/tool-session-query'
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `maxSearchResults` | `number` | `100` | 单次检索调用返回的最多已授权命中数，必须是正的安全整数 |
| `searchTimeoutMs` | `number` | `30000` | `session_search` 与 `session_event_search` 的工具超时（毫秒），必须是 `1` 到 `2147483647` 之间的整数 |

[`src/index.ts`](src/index.ts) 定义了 `Config`、五个工具定义与 `apply()`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明调用如何被授权、分页与渲染；对外可观察的约定见[使用本包](#use-this-package)与[模型体验](#model-experience)。

### 设计概念

`apply()` 校验配置，添加 `tool:session-query` 系统提示词段落，并通过 `ctx.tools.register(defineTool(...))` 注册五个工具。每次调用都要求调用方绑定了 agent，否则报 `SESSION_QUERY_TOOL_MISSING_AGENT`；省略 `session_id` 时，目标为调用方自身会话。两个检索工具以 `searchTimeoutMs` 作为工具超时，且未标记为可并发；溯源与读取工具标记为可并发，不设超时。

授权比较的是会话头：调用方自身会话始终可读；其他会话只有在调用方会话头带有 `cwd`、且目标的 `cwd` 与之相等时才可读。对于调用方自身会话以外的直接目标，系统在任何读取之前用 `ctx.sessionQuery.filterSessions` 预先授权，并再次校验每个返回的观测结果，因此观测到的会话头不再匹配的目标会报 `SESSION_QUERY_TOOL_UNAUTHORIZED`。`session_search` 始终追加 `cwd` 过滤条件，从命中中剔除调用方自身会话，并只保留 `parent_session_ids` 中已授权的 id；没有剩余的父会话取值时，直接返回空结果而不发起检索，因此隐藏的父会话与不存在的父会话看起来完全相同。`session_trace` 在第一个未授权的会话处截断祖先列表，并把每个未授权的后代子树替换为一个标记，不泄露隐藏的 id。

检索在内部持续拉取提供方的分页，直到收集满 `maxSearchResults` 个已授权命中，因此模型从不接触游标。提供方重复返回同一个续页游标时，调用报 `SESSION_QUERY_INVALID_CURSOR`；游标失效时报 `SESSION_QUERY_STALE_CURSOR`，系统不会自动重新开始。对当前会话，`session_event_search` 把序号范围限制在最近一个步骤开始之前，因此发起调用的步骤本身不在结果中。

每个 `ctx.sessionQuery` 调用都经过 `serviceBoundary.call`：它用 `ctx.logger.warn` 记录完整错误链，并返回固定的模型安全消息与错误码；未知失败统一为 `SESSION_QUERY_TOOL_FAILED`。调用方取消优先于服务错误。标题读取失败时保留基础结果，只在标题处加注。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、`Config`、系统提示词段落与五个工具的注册 |
| [`src/input.ts`](src/input.ts) | 参数 schema、查询规范化，以及会话与事件过滤条件的构造 |
| [`src/operations.ts`](src/operations.ts) | 各工具的执行逻辑与内部分页拉取 |
| [`src/workspace-access.ts`](src/workspace-access.ts) | 调用方身份、`cwd` 授权、标题读取与血缘脱敏 |
| [`src/service-boundary.ts`](src/service-boundary.ts) | 错误隔离与模型安全的错误转换 |
| [`src/presentation.ts`](src/presentation.ts) | 结果的文本渲染与调用卡片展示 |
| [`tests/tool-session-query.spec.ts`](tests/tool-session-query.spec.ts) | 注册、输入校验、授权、分页与渲染测试 |
| [`tests/sqlite-integration.spec.ts`](tests/sqlite-integration.spec.ts) | 针对 SQLite 提供方的端到端检索测试 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/experimental/`](../README.zh.md) — 按需启用的实验性插件分组概览。
- [`@game-agent/experimental-session-search`](../session-search/README.zh.md) — 把本插件与内存 SQLite 索引一起挂载的 profile 层。
- [`@game-agent/session-query`](../../session-query/session-query/README.zh.md) — 工具所调用的 `ctx.sessionQuery` 约定。
- [`@game-agent/session-query-sqlite`](../../session-query/session-query-sqlite/README.zh.md) — 为检索工具提供能力的 SQLite FTS5 提供方。
- [`@game-agent/tools`](../../core/tools/README.zh.md) — 工具所经过的注册表与执行流水线。

-----

<a id="model-experience"></a>
## 模型体验

挂载期间，本插件添加 `tool:session-query` 系统提示词段落：它告诉模型用 `session_search` 或 `session_event_search` 查找既往工作，说明结果不带游标且限定在工作区内，并建议在命中后用 `session_trace`、`session_event_trace` 或 `session_event_read` 跟进。会话没有标题时渲染为 `untitled`，标题读取失败时追加 `(title unavailable: <code>)`。失败以固定消息与错误码呈现给模型，绝不包含底层诊断信息。

### `session_search`

#### 模型看到什么

工具 schema `session_search({ query, session_ids?, created_at_from?, created_at_to?, parent_session_ids?, include_root_sessions?, availability?, event_seq_from?, event_seq_to?, event_time_from?, event_time_to?, event_types?, event_surfaces? })`，其说明写明它在调用方工作区内检索此前的会话，并为每个会话返回匹配度最高的事件。时间边界是带 `Z` 或数字时区偏移的 ISO 8601 时间戳，均为闭区间；`availability` 取 `live` 或 `persisted`，`event_surfaces` 取 `current`、`shadowed` 或 `log-only`；传入的数组不能为空。结果以 `Session search results (<n>):` 开头，每个会话一段，包含其 id、标题、`Created`、`Parent`（`root`、父会话 id 或 `[outside workspace]`）、`Availability`、`Best match`（序号、类型、surface、时间）与 `Snippet`。没有命中时渲染为 `No prior session matches found.`；结果达到上限时，末尾追加 `Result cap reached. Narrow the query or add filters to find additional matches.`。

#### Token 影响

挂载期间每次请求都带上五个 schema 中最大的一个（含十三个参数）；结果中每个会话占六行短文本，最多 `maxSearchResults` 个会话。

#### KV Cache 影响

插件挂载期间 schema 不变，保持在稳定的请求前缀中；结果作为普通工具结果追加。

### `session_event_search`

#### 模型看到什么

工具 schema `session_event_search({ session_id?, query, seq_from?, seq_to?, time_from?, time_to?, event_types?, surfaces? })`，其说明写明它在单个已授权会话中检索此前的事件，且对当前会话排除发起本次调用的步骤。结果以 `Session <id> — <title>` 开头，随后是 `Event search results (<n>):`，每个命中占一行 `seq | type | surface | time` 和一行 `Snippet`；没有命中时为 `No prior event matches found.`；结果达到上限时，末尾追加与 `session_search` 相同的上限提示。

#### Token 影响

挂载期间每次请求多一个中等大小的 schema；每个命中占两行短文本，最多 `maxSearchResults` 个命中。

#### KV Cache 影响

插件挂载期间 schema 不变，保持在稳定的请求前缀中。

### `session_trace`

#### 模型看到什么

工具 schema `session_trace({ session_id? })`，其说明为读取单个会话周围已授权的血缘。结果先列出目标会话的 id、标题、`Created` 与 `Availability`，再以缩进树的形式列出 `Ancestors (nearest first):` 与 `Descendants:`。`- none (target is a root session)` 表示根会话，`- [outside workspace boundary]` 标出祖先链离开工作区或不完整的位置，`- [outside workspace subtree]` 替代每个隐藏的后代子树。

#### Token 影响

挂载期间每次请求多一个小型 schema；结果中每个可见的祖先与后代各占一行。

#### KV Cache 影响

插件挂载期间 schema 不变，保持在稳定的请求前缀中。

### `session_event_trace`

#### 模型看到什么

工具 schema `session_event_trace({ session_id?, seq })`，其说明为读取单个事件的每一条直接替换关系与来源引用关系。结果列出目标事件（`seq | type | surface | time`）、`Replaced by`、`Replacement chain`、`Events replaced by target`、`Events cited directly as sources` 与 `Direct derived events`，空项显示为 `none`。

#### Token 影响

挂载期间每次请求多一个小型 schema；结果为七行短文本加上所列的序号。

#### KV Cache 影响

插件挂载期间 schema 不变，保持在稳定的请求前缀中。

### `session_event_read`

#### 模型看到什么

工具 schema `session_event_read({ session_id?, seq, before?, after? })`，其说明为读取一个完整、未删节的事件，并可附带相邻原始事件的摘要。结果先显示 `Target event seq <n>:`，随后在围栏代码块中以格式化 JSON 给出整个事件，再按需列出 `Before:` 与 `After:`，每个相邻事件一行 `seq | type | time`，其下缩进显示语义文本，或显示 `(no semantic text)`。

#### Token 影响

挂载期间每次请求多一个小型 schema；结果大小取决于目标事件（从不删节），再加上所请求相邻事件的文本。

#### KV Cache 影响

插件挂载期间 schema 不变，保持在稳定的请求前缀中。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下为对照 [`src/operations.ts`](src/operations.ts) 与 [`src/workspace-access.ts`](src/workspace-access.ts) 核实的当前行为：

- 授权是会话头之间 `cwd` 的精确匹配；记录在其他目录下的会话始终不可见。
- 没有 `cwd` 的调用方会话只能读取自身，`session_search` 会报 `SESSION_QUERY_TOOL_UNAUTHORIZED`。
- 当 `ctx.sessionQuery` 提供方禁用了全文检索时（例如 `openAt: 'never'` 的 `@game-agent/session-query-sqlite`），两个检索工具都报 `SESSION_QUERY_SEARCH_DISABLED`；溯源与读取工具仍可使用。
- 结果在 `maxSearchResults` 处截止且没有续页；模型必须缩小查询范围或增加过滤条件才能看到更多结果。
- 提供方游标失效时，调用报 `SESSION_QUERY_STALE_CURSOR`，模型必须重新发起整个检索。
- `session_event_read` 不删节地返回目标事件，因此大事件会产生大的工具结果；本包不施加任何大小限制。
- 没有任何随仓库发布的 bundle 直接挂载本插件；`@game-agent/experimental-session-search` 在其 profile 层中挂载它。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
