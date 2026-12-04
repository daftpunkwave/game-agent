---
description: "按需启用的 profile 层：为 agent 提供五个工具，用于搜索和读取同一工作区的历史会话，由一个隔离的、首次搜索时打开的内存 SQLite 索引支撑。"
kind: "package-bundle"
---

# @game-agent/experimental-session-search

[English](README.md) | 中文

## 概述

`@game-agent/experimental-session-search` 是一个 profile 层，让 agent（智能体）搜索和读取当前工作区的历史会话，例如回答之前某个问题是怎么修好的。其补丁插入一个隔离的分组，内含一个首次搜索时才打开的内存 `@game-agent/session-query-sqlite` 索引，以及添加五个会话历史工具的 `@game-agent/tool-session-query`。该分组拥有自己的 `ctx.sessionQuery`，因此分组之外 profile 原有的提供方保持不变。在 profile 启用本 bundle 之前，GUI 列表不会显示它。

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

### 在 profile 中启用本 bundle

在 `$GAME_AGENT_HOME/profiles/<name>` 下某个 profile 的 `gameAgent.profile.bundles` 中，把 `"@game-agent/experimental-session-search"` 列在 `"@game-agent/base"` 之后，然后用 `pnpm game-agent --profile <name>` 启动。插入的各行从外层树注入 `sessions`、`sessionProjections`、`tools`、`systemPrompt` 与 `agents`，这些服务均由 `@game-agent/base` 挂载。

```json
{
  "name": "game-agent-profile-session-search",
  "private": true,
  "dependencies": {},
  "gameAgent": {
    "profile": {
      "bundles": ["@game-agent/base", "@game-agent/experimental-session-search"]
    }
  }
}
```

[`package.json`](package.json) 把 `gameAgent.bundle.listedByDefault` 设为 `false`，因此在 profile 启用或安装本 bundle 之前，GUI 列表不会显示它。

### 包含的变更与能力

[`game-agent.patch.yml`](game-agent.patch.yml) 插入一个分组：

| 行 | 职责 | 详情 |
|---|---|---|
| `optional-session-search`（`kernel:group`） | 隔离 | `isolate: { sessionQuery: true }` 为分组内各行提供独立的 `ctx.sessionQuery` 作用域 |
| `optional-session-query-sqlite` | 全文索引 | `@game-agent/session-query-sqlite`，配置为 `path: ':memory:'` 与 `openAt: first-search`；SQLite 在首次搜索时打开，索引只在进程存续期间存在 |
| `optional-tool-session-query` | 模型工具 | `@game-agent/tool-session-query`，使用默认配置（`maxSearchResults: 100`、`searchTimeoutMs: 30000`）；注册五个工具与一个系统提示词段落 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

本包没有自己的插件。[`src/index.ts`](src/index.ts) 是一个空模块入口；bundle 的实质就是补丁。补丁插入一个 `kernel:group` 行，其 `config` 列出两个子行。由于该分组隔离了 `sessionQuery`，子行 `@game-agent/session-query-sqlite` 只在分组内提供 `ctx.sessionQuery`，`@game-agent/tool-session-query` 解析到的也是这个提供方；在分组之外，`ctx.sessionQuery` 仍解析到 profile 自己的提供方，例如 `@game-agent/base` 中 `openAt: never` 的挂载。其他注入的服务从外层树解析。

由于索引路径是 `:memory:`，每个进程都从空索引开始。每次搜索时，提供方先对账来自 `ctx.sessions` 的存活会话，以及在挂载了 `ctx.sessionPersistence` 时的已持久化会话，再查询自己的 SQLite FTS5 表。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`game-agent.patch.yml`](game-agent.patch.yml) | 隔离的分组及其两个子行 |
| [`package.json`](package.json) | 声明带 `patch` 与 `listedByDefault: false` 的 `gameAgent.bundle`，并依赖两个子行所在的包 |
| [`src/index.ts`](src/index.ts) | 空模块入口 |
| [`locale/en.json`](locale/en.json) 及七种译文 | Bundle 展示标题与说明；详细用法保留在本 README 中 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/experimental/`](../README.zh.md) — 实验性包的分组概览。
- [`@game-agent/tool-session-query`](../tool-session-query/README.zh.md) — 五个工具、它们的参数与工作区授权。
- [`packages/session-query/`](../../session-query/README.zh.md) — 这些行提供并消费的 `ctx.sessionQuery` seam。
- [`@game-agent/session-query-sqlite`](../../session-query/session-query-sqlite/README.zh.md) — 索引配置、对账与 FTS5 排序。
- [`@game-agent/kernel-group`](../../kernel/group/README.zh.md) — 分组行与隔离。

-----

<a id="model-experience"></a>
## 模型体验

间接影响：通过 `@game-agent/tool-session-query` 行，由该包负责工具 schema 与结果格式。

#### 模型看到什么

名为 `tool:session-query` 的系统提示词段落告诉模型：查找历史会话用 `session_search`，在单个会话内查找用 `session_event_search`，找到有用的命中后再用追溯与读取工具跟进。五个工具如下：

| 工具 | 作用 |
|---|---|
| `session_search` | 在调用方工作区的其他会话中做字面全文搜索，每个会话返回匹配度最高的事件；过滤条件涵盖会话 id、创建时间、父会话、可用性与事件元数据 |
| `session_event_search` | 在一个已授权会话内做字面全文搜索；在当前会话中搜索时排除发起本次调用的步骤 |
| `session_trace` | 某个会话周围的祖先与后代谱系，限于调用方工作区 |
| `session_event_trace` | 某个事件的直接替换记录，以及它与被引用源事件之间的关系 |
| `session_event_read` | 一个完整事件，可选附带相邻原始事件的摘要 |

#### Token 影响

挂载期间每次请求多五个工具 schema 与一个简短的提示词段落。一次搜索结果最多列出 100 条命中，每条附带最多 240 个码位的摘录；一次读取结果携带一个完整事件。

#### KV Cache 影响

bundle 挂载期间 schema 与提示词段落固定不变，保持在稳定的请求前缀中；添加或移除本 bundle 会改变工具列表和缓存前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前约束来自插入的各行及其配置。

- **内存索引**：索引不会跨进程保留；每个进程的首次搜索都要打开 SQLite 并建立索引。
- **工作区范围**：`session_search` 只返回工作目录与调用方相同的会话，且从不返回调用方自身的会话；没有工作区的会话无法搜索或读取其他会话。
- **依赖内置 SQLite**：索引使用带 FTS5 的 `node:sqlite`；打开失败时，搜索调用以 `SESSION_QUERY_INDEX_FAILED` 失败。
- **结果上限**：一次搜索最多返回 100 条命中（`maxSearchResults`），达到上限时结果会注明。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
