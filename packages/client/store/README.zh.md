---
description: "不依赖 React 的可观察快照与存储契约，及基于 Zustand vanilla 与 Immer 的引擎：为客户端代码提供 createSnapshotStore、defineStore 与存储句柄。"
kind: "package-library"
---

# @game-agent/client-store

[English](README.md) | 中文

## 概述

`@game-agent/client-store` 定义与框架无关的快照与存储契约（`ObservableSnapshot`、`StoreSpec`、`StoreHandle`、`StoreInstance`、`PropsStore`），并提供基于 Zustand vanilla 与 Immer 的引擎实现，不依赖 React。`createSnapshotStore` 创建可通过 `update` 与 `set` 写入的存储；`defineStore` 把 `init`/`persist`/`actions` 声明转换为句柄，其已声明的动作构成组件可见的全部写入方式。渲染框架所用的选择器 hook 只在此处定义类型，由其他层构建。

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

### 何时使用

需要任何客户端代码都可更新的纯可观察状态容器时使用 `createSnapshotStore`；需要所有写入都经过已声明动作集时使用 `defineStore`。如果数据源只需要 `getSnapshot` 与 `subscribe`，只导入 `ObservableSnapshot` 即可，[`@game-agent/client-config`](../config/README.zh.md) 的同步配置字段就是如此。

### 入口点

创建存储、订阅变化，并通过 Immer draft 写入；精确契约见 [`src/index.ts`](src/index.ts) 与 [`src/contract.ts`](src/contract.ts)。

```ts
import { createSnapshotStore, defineStore } from '@game-agent/client-store'

const status = createSnapshotStore({ online: true })
const unsubscribe = status.subscribe(() => { render(status.getSnapshot()) })
status.update((draft) => { draft.online = false })
unsubscribe()

const counter = defineStore({
  init: () => ({ count: 0 }),
  actions: { add: (draft, by: number) => { draft.count += by } },
})
counter.create().actions.add(2)
```

默认 `flush: 'sync'` 下，订阅者与变化在同一 tick 内运行；`flush: 'raf'` 把一个动画帧内的变化合并为一次通知，在没有 `requestAnimationFrame` 的环境中退化为微任务批处理。抛出异常的订阅者会被记录日志，不会阻止其他订阅者。`persist: { name }` 以 JSON 形式把整个值保存在 `localStorage` 中；存储不可用或写入失败时，存储本身照常工作，只是不再持久化。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

`createSnapshotStore` 以 `subscribeWithSelector` 包装 `zustand/vanilla` 的 `createStore`。`update` 运行 Immer `produce` 并整体替换状态，因此标量与数组根状态都能正确处理；`set` 绕过 Immer，所以在非生产环境下会深度冻结传入的值。持久化采用手写的整值 JSON 方案，因为 Zustand 的 persist 中间件会把原始类型状态展开成对象。`defineStore` 返回引擎句柄，其 `create(scopeKey)` 会给持久化键追加 `.<scopeKey>` 后缀，并把每个动作绑定到 `store.update`；`clearPersisted()` 删除已保存的条目，作用域销毁时从不调用它。

| 文件 | 职责 |
|---|---|
| [`src/contract.ts`](src/contract.ts) | 与框架无关的契约：`ObservableSnapshot`、选择器 hook 类型、`ActionsDecl`、`StoreSpec`、`StoreHandle`、`StoreInstance`、`PropsStore`、`DefineStore` |
| [`src/index.ts`](src/index.ts) | 引擎：`createSnapshotStore`、`defineStore`、`SnapshotStore`、`notifySubscribers`、`shallowEqual` 与契约重新导出 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`client/`](../README.zh.md) — 客户端连接、存储与上传包分组总览。
- [`@game-agent/client-config`](../config/README.zh.md) — 基于 `ObservableSnapshot` 的同步配置字段。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/client-store` 只保存客户端状态，从不格式化模型提示词、消息或工具。

#### KV Cache 影响

客户端存储状态从不进入模型请求，因此对 KV Cache 无影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 本包不提供 React 或其他框架绑定：`SnapshotSelectorHook` 与 `PropsStore` 仅是类型，构建选择器 hook 的渲染层不在本仓库中。
- 持久化仅支持 `localStorage`，且以相同持久化键创建的所有实例共享同一个存储条目；调用方需保证每个键只有一个活跃实例。
- 使用 `flush: 'raf'` 时，在帧中途挂载的组件可能读到比现有订阅者已收到通知更新的状态，直到下一次刷新为止。

### 开发备注

<a id="dev-note"></a>

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
