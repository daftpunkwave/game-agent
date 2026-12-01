---
description: "独立于编译器的 Remote 方法装饰器、错误与 JSON 传输载体，以及宿主机与客户端共用的 Typert 协议类型库。"
kind: "package-library"
---

# @game-agent/typert-protocol

[English](README.md) | 中文

## 概述

`@game-agent/typert-protocol` 定义 **game-agent** 宿主机、客户端与生成 `./remote` 产物共用的无编译器依赖 RPC 装饰器、服务绑定、错误载体、JSON 安全校验与 TypeScript 协议契约。服务作者使用 `@Remote`、`@RemoteScope`、`TypertRemoteService`、`RemoteError` 与 `principalOf` 时无需在运行时引入 `typescript` 或 `zod`；客户端组装代码则消费 `createTypertRemoteInfo`、`RemoteResult` 与 `RemoteStreamHandle`。本包不执行 AST 分析，也不单独校验严格线协议 schema。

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

在声明支持远程导出的 kernel（插件内核）服务、抛出类型化 `RemoteError`、读取 `ctx.invocation` 或装配生成 `./remote` 定义时导入 `@game-agent/typert-protocol`。

### 何时使用

业务包、控制器（`@game-agent/api-*`）与网关（`@game-agent/api-remote-gateway`）应依赖 `@game-agent/typert-protocol`（及其 `./types`、`./remote-info` 子路径），而非直接依赖 `@game-agent/typert-generator`，从而避免把 TypeScript 编译器带入运行时产物。

### 入口与调用

在 `TypertRemoteService` 子类上使用装饰器标记方法，并按 [`src/index.ts`](src/index.ts) 的导出接口读取调用来源或原型标记：

```ts
import type { Context } from '@game-agent/kernel'
import { Remote, TypertRemoteService, principalOf } from '@game-agent/typert-protocol'

export class ExampleService extends TypertRemoteService {
  constructor(ctx: Context) {
    super(ctx, 'example')
  }

  @Remote
  async ping(): Promise<string> {
    const caller = principalOf(this.ctx.invocation)
    return caller === undefined ? 'owner' : caller.kind
  }
}
```

原型标记在装饰器执行时即进行校验（拒绝私有/静态成员、非法端点段名及空 `resources`），而 `isRemoteJsonValue` 与 `remoteErrorOf` 返回布尔值或 `undefined`。完整接口契约见 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明无编译器支持下的原型描述符、调用上下文绑定与跨 Realm 识别机制；对外装饰器与类型契约见[使用本包](#use-this-package)。

### 设计思路

`@Remote` 与 `@RemoteScope` 采用标准 ECMAScript Stage-3 类方法装饰器，在 `addInitializer` 中把冻结的 v1 描述符（`@game-agent/typert-protocol/remote-methods`）写入服务类原型；`remoteMethods(service)` 按声明顺序返回浅拷贝数组。`bindTypertRemote` 与 `TypertRemoteService` 在根 `Context` 上安装默认返回 `undefined` 的 `invocation` 访问器，仅在网关派生的调用上下文中由自有属性覆盖。`RemoteError` 继承 `GameAgentError` 并携带 `isDSHRemoteError: true` 标记，使 `remoteErrorOf` 可跨打包边界通过标记与 `code` 识别错误而不依赖 `instanceof`。`isRemoteJsonValue` 递归检查普通对象与稠密数组，拒绝 `NaN`、无穷大、`-0`、循环引用、Symbol 键与非普通原型（`isRemoteUplinkItem` 额外放行顶层 `undefined`）。`src/remote-info.ts` 的 `createTypertRemoteInfo(spec, zod)` 借助调用方传入的 Zod 实例懒加载构建描述符、`input({ strict })` 解析器与直接 `invoke` 包装函数。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `@Remote`、`@RemoteScope`、`TypertRemoteService`、`bindTypertRemote`、`remoteMethods` 与段名校验 |
| [`src/types.ts`](src/types.ts) | 协议类型、`Context` 扩展（`typert`、`invocation`）、`RemoteResult`、`RemoteStreamHandle` 与注册表契约（`./types`） |
| [`src/remote-info.ts`](src/remote-info.ts) | 懒装配工具 `createTypertRemoteInfo` 与 `isTypertRemoteMethod`（`./remote-info`） |
| [`src/remote-error.ts`](src/remote-error.ts) | 跨打包边界 `RemoteError` 与 `remoteErrorOf` |
| [`src/remote-access.ts`](src/remote-access.ts) | `RemoteAccessResourceKind`、`RemoteAccessResource` 与 `RemoteAccessResourceOf` |
| [`src/principal.ts`](src/principal.ts) | 读取非属主调用方身份的 `principalOf` 辅助函数 |
| [`src/owned-value.ts`](src/owned-value.ts) | `TYPERT_OWNED_VALUE` 标识、`typertOwnedValue` 与 `isTypertOwnedValue` |
| [`src/json-value.ts`](src/json-value.ts) | `isRemoteJsonValue` 与 `isRemoteUplinkItem` 无损 JSON 校验守卫 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [typert/ 包分组](../README.zh.md) — Typert 协议、生成器、注册表与加载器总览。
- [@game-agent/typert-registry](../registry/README.zh.md) — `TypertRegistryContract` 在 `ctx.typert` 上的运行时实现。
- [@game-agent/typert-generator](../generator/README.zh.md) — 生成供 `createTypertRemoteInfo` 消费描述符的构建期编译器。
- [@game-agent/error](../../util/error/README.zh.md) — `RemoteError` 继承的 `GameAgentError` 基类。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `@game-agent/typert-protocol` 仅定义 RPC 装饰器、线协议安全校验与 TypeScript 协议契约，不注册模型工具、提示词或对话消息。

#### KV Cache 影响

本库从不构造或修改模型输入或工具定义，对 KV Cache 没有任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

基于当前源码与测试验证的限制如下：

- `@Remote` 与 `@RemoteScope` 装饰器仅记录原型级方法名、流模式、接收器类型与资源读取器；严格参数编解码器及 JSON Schema 投影必须依赖 `@game-agent/typert-generator` 构建期生成。
- `remoteErrorOf` 通过结构化标记 `isDSHRemoteError: true` 与字符串 `code` 而非 `instanceof` 识别 `RemoteError`，未携带该标记的普通异常不会被归类为远程失败。
- `isRemoteJsonValue` 拒绝 `-0`、非有限浮点数、稀疏数组、Symbol 键与非普通原型；顶层 `undefined` 仅在 `isRemoteUplinkItem` 中合法。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
