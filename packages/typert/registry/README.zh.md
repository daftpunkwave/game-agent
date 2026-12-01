---
description: "注册 ctx.typert 服务的 kernel 插件，存储生成的 Zod schema、包反射元数据、调用描述符、查找表与资源声明。"
kind: "package-reference"
---

# @game-agent/typert-registry

[English](README.md) | 中文

## 概述

`@game-agent/typert-registry` 提供 `ctx.typert`（`TypertRegistry`）kernel（插件内核）服务，在宿主机与浏览器客户端上下文中统一存储生成的 schema、包反射元数据、调用描述符、查找/上下文解析器及资源声明。所有注册均通过 `ctx.effect` 原子绑定，并返回可等待的 `TypertDisposer`，在所属 fiber 释放时自动撤回全部 schema、描述符与提供方。重复键名或非法端点在注册阶段立即报错，而 Zod schema 仅在首次查询时懒加载实例化。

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

在 kernel 根上下文挂载一次 `@game-agent/typert-registry`，以便 `@game-agent/typert-loader`、网关及业务插件通过 `ctx.typert` 注册并查询运行时元数据。

### 何时选用

在 Node.js 宿主端（默认入口）和浏览器客户端根上下文（`@game-agent/typert-registry/client`）中均应选用 `@game-agent/typert-registry` 作为唯一的 `ctx.typert` 提供方。可搭配 `@game-agent/typert-loader` 自动挂载 `./typert` 产物，或在独立组合与测试中手动调用 `ctx.typert.register()`。

### 最小配置

在 `game-agent.patch.yml` 中无参挂载宿主插件，或在浏览器根上下文安装 `./client` 入口：

```yaml
- id: typert
  name: '@game-agent/typert-registry'
```

辅助函数（`typertKey`、`typertPackageKey`、`typertEndpoint`）与服务方法（`register`、`get`、`resolve`、`list`、`getPackage`、`listPackages`、`toJSONSchema`，以及 `local`、`remotes`、`lookups`、`contexts`、`resources`）定义于 [`src/index.ts`](src/index.ts) 与 [`src/service.ts`](src/service.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明 `TypertRegistry` 如何管理五个子存储、执行原子校验以及绑定 fiber 级清理；挂载方式见[使用本包](#use-this-package)。

### 设计思路

`TypertRegistry`（`super(ctx, 'typert')`）将状态划分到五个受控存储中：`localStore`（当前环境的 `InvocationDescriptor` 与 `hasSeen` 历史跟踪）、`remoteStore`（消费方挂载的 `TypertRemoteContribution` 包）、`lookupStore`（宿主对象查找提供方及可被 `configure` 覆盖的解析器）、`contextStore`（`registerHost`/`configureHost`/`registerClient` 上下文适配器）以及 `resourceStore`（非 `global` 资源类型的 `field` 或 `resolve` 声明）。调用 `ctx.typert.register(contribution)` 会先完整校验 `<package>#<face>` 身份、`<package>#<name>` schema 键与调用描述符，再通过 `this.ctx.effect(...)` 绑定提交与注销逻辑。已注册的 `ZodType` 工厂直到首次 `get`、`resolve` 或 `list` 时才缓存实例化；`toJSONSchema` 每次按需生成新的 JSON Schema。变更订阅监听器被包裹在 `try/catch` 中，失败时经 `ctx.logger.warn` 记录而不会影响其他订阅者。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 宿主入口，重导出 `TypertRegistry`、键构造函数、类型与 `TypertRegistryContract` 扩展 |
| [`src/client/index.ts`](src/client/index.ts) | 浏览器客户端插件入口（`inject = []`、`apply`），安装 `TypertRegistry`（`./client`） |
| [`src/service.ts`](src/service.ts) | `TypertRegistry` 服务本体、校验规则以及 `local`/`remotes`/`lookups`/`contexts`/`resources` 存储 |
| [`src/types.ts`](src/types.ts) | 纯类型定义：包反射模型、schema 工厂与过滤参数（`./types`） |
| [`locale/en.json`](locale/en.json) | 英文插件元信息标题（`typert-registry`） |
| [`locale/zh.json`](locale/zh.json) | 中文插件元信息标题 |
| [`tests/typert.spec.ts`](tests/typert.spec.ts) | 原子注册、懒加载 schema、查找/上下文覆盖与注销清理单元测试 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [typert/ 包分组](../README.zh.md) — Typert 协议、生成器、注册表与加载器总览。
- [@game-agent/typert-protocol](../protocol/README.zh.md) — 本包实现的 `TypertRegistryContract`、调用与资源协议定义。
- [@game-agent/typert-loader](../loader/README.zh.md) — 自动把宿主 `./typert` 清单写入 `ctx.typert` 的加载器集成插件。
- [@game-agent/api-remote-gateway](../../api/remote-gateway/README.zh.md) — 基于 `ctx.typert` 分发 Remote 调用的消费方网关。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `@game-agent/typert-registry` 仅作为进程内运行时的生成 schema 与反射描述符存储，不向模型暴露工具、提示词或消息。

#### KV Cache 影响

本包不修改模型请求、工具定义或对话历史，对 KV Cache 没有任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

基于当前源码与测试验证的限制如下：

- `<package>#<face>`、schema 键（`<package>#<name>`）、端点（`<namespace>/<method>`）、lookup 键、Context 键与资源类型均禁止重复注册；更新条目必须先释放此前的注册句柄。
- `toJSONSchema` 每次调用都会重新执行 `z.toJSONSchema` 且不缓存结果，而 `get` 与 `resolve` 会缓存已实例化的 `ZodType`。
- 运行时不执行 TypeScript 类型分析或 schema 合成；缺少 `./typert` 构建产物的包必须手动构造 `TypertContribution` 调用 `ctx.typert.register()`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
