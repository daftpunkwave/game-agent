---
description: "网页访问注册表（ctx.web）：管理搜索与抓取提供方，选择结果与注册顺序无关，提供 WebError 错误分类，并为提供方选择器提供 listProviders 远程方法。"
kind: "package-reference"
---

# `@game-agent/web`

[English](README.md) | 中文

## 概述

`@game-agent/web` 注册 `ctx.web`（`WebRuntime`），即网页工具所调用的搜索与抓取提供方注册表。每次搜索或抓取都在执行时选择提供方：优先使用配置的 id，其次是按路由优先的搜索提供方，再次是唯一可用的提供方；选择结果从不依赖注册顺序。失败以带稳定错误码的 `WebError` 报出，`listProviders` 让客户端构建提供方选择器。任何网页能力都以本包为基础；它本身不访问网络。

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

在任何提供方以及 [`@game-agent/tool-web`](../tool-web/README.zh.md) 之前挂载 `web`；提供方调用 `registerSearchProvider()` 或 `registerFetchProvider()` 注册。

### 适用场景

需要让 agent 搜索或抓取网页内容，或要在不改动工具的情况下接入新的搜索、抓取后端时，选用 `@game-agent/web`。提供方实现 [`src/types.ts`](src/types.ts) 中的 `WebSearchProvider` 或 `WebFetchProvider`（`id`、`available()`、可选的 `ready()`，以及 `search()` 或 `fetch()`）。

### 最小配置

```yaml
- id: web
  name: '@game-agent/web'
  config:
    fetchProvider: http
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `searchProvider` | `string` | 无 | 搜索提供方 id；未设置时使用 `GAME_AGENT_WEB_SEARCH_PROVIDER` |
| `fetchProvider` | `string` | 无 | 抓取提供方 id；未设置时使用 `GAME_AGENT_WEB_FETCH_PROVIDER` |

两个字段在每次调用时读取，因此修改设置后的下一次搜索或抓取即生效。[`src/index.ts`](src/index.ts) 定义了 `WebRuntime` 及其 `Config`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明提供方如何选择；配置见[使用本包](#use-this-package)。

### 设计概念

配置的 id 必须对应已注册且可用的提供方（否则为 `WEB_PROVIDER_CONFIGURED_MISSING`、`WEB_PROVIDER_CONFIGURED_UNAVAILABLE`）。没有配置时，搜索先按其所服务请求的模型路由选择优先提供方：`messages` 与 `messages-account` 路由用 `messages`，其他路由及不服务于模型请求时用 `search-api`。否则唯一可用的提供方胜出；有多个可用时以 `WEB_PROVIDER_AMBIGUOUS` 失败，一个都没有时以 `WEB_PROVIDER_UNAVAILABLE` 失败。`searchReady()` 与 `fetchReady()` 只询问将被选中的提供方，选择本身失败时回答 true，让实际调用报出错误。注册与注销会发出 `web/providers-changed`；搜索结果截断到 `maxResults`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `WebRuntime`：注册表、选择、就绪判断、`listProviders` 与 `web/providers-changed` |
| [`src/types.ts`](src/types.ts) | 提供方接口、请求与结果类型、`WebError` 与事件声明 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/web/`](../README.zh.md) — 网页注册表、抓取提供方与工具的分组概览。
- [`@game-agent/web-fetch-http`](../web-fetch-http/README.zh.md) — 本仓库自带的抓取提供方。
- [`@game-agent/tool-web`](../tool-web/README.zh.md) — 调用 `ctx.web` 的面向模型工具。
- [`@game-agent/api-remotes`](../../api/remotes/README.zh.md) — 把 `web/providers-changed` 转发给远程客户端。

-----

<a id="model-experience"></a>
## 模型体验

间接影响：通过 [`@game-agent/tool-web`](../tool-web/README.zh.md)，其工具只在 `searchReady()` 或 `fetchReady()` 对该步路由回答 true 时才被该步准入。

#### KV Cache 影响

注册表不增加提示词文本；注册或移除提供方可能改变某一步准入哪些网页工具，从而改变请求前缀中的工具列表。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下为对照 [`src/index.ts`](src/index.ts) 核实的当前行为：

- 本仓库不自带搜索提供方；路由优先规则所指的 id（`messages`、`search-api`）只能由另行加入的提供方提供。
- 有两个及以上可用提供方且没有配置时，每次调用都以 `WEB_PROVIDER_AMBIGUOUS` 失败。
- 提供方 id 是注册表键；以相同 id 再注册一个提供方会以 `WEB_DUPLICATE_PROVIDER` 失败。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
