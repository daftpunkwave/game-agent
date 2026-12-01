---
description: "作用域上下文注册与事件路由库（@game-agent/scope）：创建隔离的 Kernel 作用域、分层管理作用域注册表并按作用域链过滤事件分发。"
kind: "package-library"
---

# @game-agent/scope

[English](README.md) | 中文

## 概述

`@game-agent/scope` 在 `@game-agent/kernel` 之上提供作用域标识绑定（`createScope`、`scopeOf`）、父子作用域链管理（`bindScopeParent`）、纯路由事件载体（`scopeTarget`、`carrierKeyOf`）以及按插入序维护的分层存储（`ScopedLayers`、`NamedEntries`、`AnonymousEntries`）。`@game-agent/agent`、`@game-agent/session`、`@game-agent/system-prompt` 与 `@game-agent/tools` 等注册表均依赖本库，实现注册项沿作用域链向下继承、事件向祖先监听器向上路由。编写作用域感知的注册表或 agent 时直接引用本库；它仅导出纯函数与类，不含插件入口。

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

### 适用场景

当需要为单个 agent 或预设创建子级隔离 `Context`（`createScope`）、构建按作用域分层遮蔽的注册表（`ScopedLayers`），或通过 `scopeTarget` 与 `Scoped<T>` 按作用域过滤 `ctx.events` 时，使用 `@game-agent/scope`。

### 入口点

创建 `Scope` 后可通过 `scopeOf(ctx)` 读取其键，或结合 `Context.filter` 与 `ScopedLayers` 管理作用域生命周期。完整约定见 [`src/index.ts`](src/index.ts) 与 [`src/store.ts`](src/store.ts)。

```ts
import { createScope, scopeOf, scopeTarget } from '@game-agent/scope'

const scope = createScope(rootCtx, { key: {}, name: 'agent:a1' })
const key = scopeOf(scope.ctx)
const target = scopeTarget(agent)
await scope.dispose()
```

`createScope()` 返回 `{ ctx, rawDispose, dispose }`；`dispose()` 会等待完整 fiber 完全停稳（包括 `fiber.inertia`），并发调用共享同一次等待过程。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明作用域祖先链、事件载体与分层存储的协同机制；使用方式见[使用本包](#use-this-package)。

### 设计概念

`createScope` 在携带 `kScope`（由 `scopeOf(ctx)` 读取）的子上下文中挂载一个无副作用宿主 fiber，并安装 `Context.filter` 钩子以依据 `scopeChainOf(carrierKeyOf(thisArg))` 匹配监听器。同一份 `scopeParents` `WeakMap` 同时支撑双向语义：`ScopedLayers` 沿父链向下汇总（子作用域继承祖先层并在 `ctx.effect()` 释放时干净撤回遮蔽），而事件分发沿父链向上传播（注册在祖先或根作用域的监听器可接收派发至子代载体的事件）。`bindScopeParent()` 会执行环检测并仅向原始绑定方返回 `ScopeParentBinding.rebind()` 句柄，防止外部任意篡改作用域继承关系。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `createScope()`、`scopeOf()`、`bindScopeParent()`、`scopeChainOf()` 与 `scopeTarget()` |
| [`src/store.ts`](src/store.ts) | `ScopedLayers`、`NamedEntries`、`AnonymousEntries` 与 `ScopeLayer` 存储原语 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/core/`](../README.zh.md) — 运行时与循环包分组总览。
- [`@game-agent/kernel`](../../kernel/kernel/README.zh.md) — 被 `scope` 扩展的 `Context`、`Context.filter` 与 `Fiber` 原语。
- [`@game-agent/agent`](../agent/README.zh.md) — 基于 `scopeTarget` 与 `createScope` 构建的 `agentCarrier` 与 `agentEvents`。
- [`@game-agent/tools`](../tools/README.zh.md) — 利用 `ScopedLayers` 管理全局与作用域级工具、限制与守卫。

-----

<a id="model-experience"></a>
## 模型体验

通过 `@game-agent/tools` 与 `@game-agent/system-prompt` 间接产生影响：`@game-agent/scope` 本身不构造任何模型消息或提示词，但决定了每个 agent 在组装请求时可见的系统提示词段落、变量与工具集合。

#### KV Cache 影响

无直接影响；作用域隔离使单个 agent 预设能够覆盖工具或人格设定而不影响并发运行的其他 agent 所共享的全局前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了严格的作用域绑定与载体约束：

- **父链单次绑定约束**：若 `key` 已绑定父作用域，再次调用 `bindScopeParent(key, parent)` 会抛出错误；仅原始绑定返回的 `ScopeParentBinding` 持有方有权调用 `rebind()`。
- **拒绝成环继承**：`bindScopeParent` 与 `rebind` 会拒绝任何在 `scopeParents` 中形成环的父级链接。
- **事件载体不暴露主体属性**：`scopeTarget()` 返回的 `Scoped<T>` 载体仅在 `WeakMap` 中保存 `ScopeKey`；监听器必须从事件负载中读取真实主体对象。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
