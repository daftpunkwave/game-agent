---
description: "核心响应式微内核库（@game-agent/kernel）：提供 Context 代理容器、Service 基类、插件 fiber、依赖注入、强类型 Events 与 ctx.effect 作用域。"
kind: "package-library"
---

# @game-agent/kernel

[English](README.md) | 中文

## 概述

`@game-agent/kernel` 是驱动 **game-agent** 全仓插件组合的基础微内核库。调用方构建根 `Context`，注册服务（`Service` 子类或 `ctx.provide()`），挂载插件（`ctx.plugin()`），声明依赖（`inject`），并按强类型事件总线派发事件（`emit`、`parallel`、`serial`、`bail`、`waterfall`）。凡经 `ctx.effect()` 注册的监听器、定时器或资源，均会在 fiber 更新或卸载时按逆序自动释放。在启动应用或编写插件时直接引用本库；它自身不暴露插件入口。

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

所有插件包与宿主组合都依赖 `@game-agent/kernel` 提供的 `Context`、`Service`、`Fiber`、`EventsService` 与 `ctx.effect()`。可选服务请使用 `ctx.get(name)` 读取，必需依赖则通过 `inject` 声明。

### 入口点

创建根 `Context` 后通过 `ctx.plugin(...)` 挂载函数或 `Service` 插件。精确约定见 [`src/index.ts`](src/index.ts) 与 [`src/context.ts`](src/context.ts)。

```ts
import { Context, Service } from '@game-agent/kernel'

const ctx = new Context()
await ctx.plugin({
  name: 'example',
  apply(child) {
    child.effect(() => () => { /* cleanup on dispose */ })
  },
})
```

`ctx.plugin(...)` 返回 `Fiber & PromiseLike<Fiber>`，启动完成时兑现，遇到配置校验失败（`ValidationError`）或初始化异常时拒绝。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明上下文、fiber、服务与副作用作用域的内部机制；公共用法见[使用本包](#use-this-package)。

### 设计概念

`new Context()` 返回由 `ReflectService.handler` 驱动的 `Proxy`，按隔离标签（`ctx[Context.isolate]`）解析服务属性并合并调用方可见的拦截元数据（`ctx[Context.intercept]`）。`RegistryService` 统一规范化函数、对象与类插件（`Service` 子类），并生成 `Fiber` 追踪 `FiberState`、`inject` 依赖与通过 `ctx.effect()` 注册的可逆副作用（包括 `yield` 清理钩子的生成器副作用）。`EventsService` 支持五种派发模式（`emit`、`parallel`、`serial`、`bail`、`waterfall`）及基于 `Context.filter` 的过滤机制。`LoggerService` 则提供命名日志器（`ctx.logger(name)`）与可插拔 `Exporter`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共入口，导出上下文、事件、fiber、日志、反射、注册表、服务与工具 |
| [`src/context.ts`](src/context.ts) | `Context` 代理容器、`extend()`、`isolate()` 与 `intercept()` |
| [`src/fiber.ts`](src/fiber.ts) | `Fiber`、`FiberState`、`Effect`、`ValidationError`、`resolveConfig()` 与销毁逻辑 |
| [`src/registry.ts`](src/registry.ts) | `RegistryService`（`ctx.plugin`、`ctx.inject`）、`Inject` 与 `Plugin` 规范化 |
| [`src/service.ts`](src/service.ts) | `Service` 基类、`[Service.init]`、`[Service.invoke]` 与拦截元数据解析 |
| [`src/events.ts`](src/events.ts) | `EventsService`（`on`、`once`、`emit`、`parallel`、`serial`、`bail`、`waterfall`） |
| [`src/reflect.ts`](src/reflect.ts) | `ReflectService`（`get`、`set`、`provide`、`accessor`、`mixin`）与 `locate()` |
| [`src/logger.ts`](src/logger.ts) | `LoggerService`、`Logger`、`Message`、`Exporter` 与 `defaultFormatters` |
| [`src/utils.ts`](src/utils.ts) | `DisposableList`、`createCallable`、`joinPrototype`、`composeError` 与栈诊断辅助 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/kernel/`](../README.zh.md) — 九包微内核家族总览。
- [微内核入门](../../../docs/kernel-primer.zh.md) — `Service`、`inject` 与 `ctx.effect` 编写指南。
- [`@game-agent/kernel-loader`](../loader/README.zh.md) — 在 `Context` 上驱动声明式配置树的插件加载器。
- [`@game-agent/schema`](../schema/README.zh.md) — `resolveConfig()` 调用的声明式配置 schema 校验器。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/kernel` 是纯插件运行时容器，不生成 LLM 消息、系统提示词段落或模型工具。

#### KV Cache 影响

无。`@game-agent/kernel` 不产生任何面向模型的提示词内容或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了微内核的依赖与生命周期约定：

- **配置校验依赖 `@standard-schema/spec`**：`resolveConfig` 通过 Standard Schema（`~standard`）协议校验插件 `Config`，不直接支持非标校验函数。
- **不包含配置文件持久化**：`Context` 与 `Fiber` 仅管理内存中的插件生命周期；基于文件的配置树与 YAML 叠层由 `@game-agent/kernel-loader` 与 `@game-agent/kernel-include` 负责。
- **同一隔离作用域内服务名唯一**：在相同隔离作用域下对已提供或已声明访问器的名称重复调用 `ctx.reflect.provide(name, value)` 会抛出错误。
- **Effect 清理会收集失败**：即使某个同步 disposer 抛错或某个异步 disposer 拒绝，所有 disposer 仍会严格逆序执行；单个失败会重新抛出，多个失败会在清理完成后以 `AggregateError` 报告。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
