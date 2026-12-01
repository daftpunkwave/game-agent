---
description: "应用选定宿主事件白名单（API_REMOTE_FORWARDED_EVENTS）的远程 BFF 转发壳，经 ctx.typertGateway 向客户端推送事件。"
kind: "package-reference"
---

# @game-agent/api-remotes

[English](README.md) | 中文

## 概述

`@game-agent/api-remotes` 提供宿主侧远程事件转发装配插件（`inject = ['typertGateway']`）。它在 `src/remote-events.ts` 中维护唯一的允许转发事件清单 `API_REMOTE_FORWARDED_EVENTS`，通过 `./types` 同步向前端导出类型安全的 `ctx.remote.$on` 事件键集合，并在运行期监听选定内核事件推送至 `ctx.typertGateway`。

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

在需要向浏览器或 UI 客户端通过 `ctx.remote.$on` 推送服务端生命周期通知的宿主配置中，与 `@game-agent/api-remote-gateway` 一同挂载 `@game-agent/api-remotes`。如需开放新的宿主转发事件，仅需在 `API_REMOTE_FORWARDED_EVENTS` 单处追加即可。

### 最小配置

`@game-agent/api-remotes` 在 [`src/index.ts`](src/index.ts) 中导出 `inject`、`apply` 与 `API_REMOTE_FORWARDED_EVENTS`，无须任何插件配置（`config: {}`）：

```ts
import * as apiRemotes from '@game-agent/api-remotes'

ctx.plugin(apiRemotes)
```

精确事件白名单定义见 [`src/remote-events.ts`](src/remote-events.ts)，纯类型键定义见 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

为防止宿主转发循环与前端订阅类型各自声明一份清单而发生漂移，`src/remote-events.ts` 持有唯一真源数组 `API_REMOTE_FORWARDED_EVENTS`，同时保持 `src/types.ts` 为纯类型模块，让客户端构建在不引入任何宿主运行时代码的情况下推导 `ctx.remote.$on` 的准确负载类型。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件 `apply`（`inject = ['typertGateway']`），订阅允许事件并推送到网关 |
| [`src/remote-events.ts`](src/remote-events.ts) | 宿主事件转发白名单唯一真源 `API_REMOTE_FORWARDED_EVENTS` |
| [`src/types.ts`](src/types.ts) | 客户端安全的 `ApiRemoteForwardedEvent` 键类型定义（`./types`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`api/`](../README.zh.md) — 远程网关与领域控制器包组概览。
- [`@game-agent/api-remote-gateway`](../remote-gateway/README.zh.md) — 将转发帧派发至连接客户端的核心网关。
- [`@game-agent/api-session-controller`](../session-controller/README.zh.md) — 产生 `api-session/*` 通知的主要会话控制器。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/api-remotes` 仅向远程 UI 客户端转发通知事件，不涉及模型提示词或工具目录。

#### KV Cache 影响

本插件只在控制面旁路转发事件帧，对 LLM 系统前缀与 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

事件透传严格遵循编译期显式白名单机制：

- 未列入 `API_REMOTE_FORWARDED_EVENTS` 的内核事件不会自动暴露给远程客户端。
- 依赖宿主上下文已挂载 `ctx.typertGateway`（`@game-agent/api-remote-gateway`）。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
