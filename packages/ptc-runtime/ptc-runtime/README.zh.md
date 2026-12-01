---
description: "抽象 PTC 执行 seam（ctx.ptcRuntime）：定义 PtcRuntime 服务基类、异步宿主绑定命名空间、PtcImage/PtcInspectableValue 包装类型以及 PtcRunResult 失败分类。"
kind: "package-reference"
---

# @game-agent/ptc-runtime

[English](README.md) | 中文

## 概述

`@game-agent/ptc-runtime` 定义 `ctx.ptcRuntime`（`PtcRuntime`），即针对宿主异步绑定执行模型编写程序的抽象服务 seam。程序异常、超时、主动中止与载体进程退出统一通过 `PtcRunResult.error` 返回，而接口约定违规会抛出 `PtcRuntimeError`。实现新的 PTC 运行后端或编写消费方（如 `@game-agent/tool-executor-ptc`）时选用本包，并在部署组合中挂载 `@game-agent/ptc-runtime-node` 等具体提供方。运行时将待执行程序视为不可信对等体，且不感知工具 schema 或会话状态。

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

消费方通过 `ctx.ptcRuntime.resolve(request)` 与 `ctx.ptcRuntime.run(spec)` 结合 JSON 兼容的宿主绑定来执行代码并收集 `output` 输出流。

### 何时选用

开发运行模型生成代码的工具执行器，或实现替代 PTC 执行载体（例如容器或 worker 线程提供方）时，依赖 `@game-agent/ptc-runtime`。在 profile 配置中请挂载 [`@game-agent/ptc-runtime-node`](../ptc-runtime-node/README.zh.md)，而不要单独挂载本抽象 seam 包。

### 最小配置

`@game-agent/ptc-runtime` 仅导出抽象类 `PtcRuntime` 与数据包装类，不包含独立插件 `Config`；消费方注入 `ptcRuntime` 并以编程方式解析和运行请求：

```ts
const spec = ctx.ptcRuntime.resolve({
  program: 'return await tools.ping({})',
  bindings: [{ global: 'tools', functions: { ping: async () => 'pong' } }],
})
const result = await ctx.ptcRuntime.run(spec)
```

`PtcRuntime`、`PtcRuntimeError` 与保留字集合见 [`src/index.ts`](src/index.ts)，`PtcRunRequest`、`PtcRunSpec` 与 `PtcRunResult` 见 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明核心 seam 不变量、值包装类型与失败分类隔离；使用方式见 [使用本包](#use-this-package)。

### 设计概念

`PtcRuntime` 将参数解析（`resolve`）与程序运行（`run`）拆分，并支持基于 `stateOwner` 对象身份的可选内存状态保留（`release`）与首次准入前的 `registerEnvironmentInitializer()` 钩子。宿主绑定通过 `PtcBindingNamespace` 暴露并可附带强类型错误构造器（`PtcBindingErrorClass`），同时拒绝 ECMAScript 保留字（`RESERVED_BINDING_WORDS`）、输出保留全局名（`RESERVED_BINDING_GLOBALS` 中的 `console`、`inspect`、`Image`）以及错误保留属性（`RESERVED_ERROR_MEMBERS` 中的 `name`、`message`、`stack`）。绑定函数除返回无损 `PtcJsonValue` 外，还可返回不可变 `PtcImage` 引用（`@game-agent/attachment`）或带自定义直接检查文本的 `PtcInspectableValue`。程序或资源故障均正交收敛至 `PtcRunFailure.kind`（`exception`、`timeout`、`abort`、`worker-exit`、`invalid-output`、`output-limit`、`protocol`、`sandbox-unavailable`），而 `PtcRuntimeError`（`PTC_RUNTIME_UNAVAILABLE`、`PTC_RUNTIME_CONFLICT`、`PTC_RUNTIME_INVALID_ARGUMENT`）严格保留给契约误用。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `PtcRuntime` 抽象服务、`PtcRuntimeError` 与保留绑定词/全局名集合 |
| [`src/types.ts`](src/types.ts) | `PtcProgramFormat`、`PtcBindingNamespace`、`PtcRunRequest`、`PtcRunSpec`、`PtcRunFailure` 与 `PtcRunResult` |
| [`src/image.ts`](src/image.ts) | `PtcImage` 不可变包装类，关联执行世界路径与 `ImageAttachmentRef` |
| [`src/inspectable-value.ts`](src/inspectable-value.ts) | `PtcInspectableValue` 包装类，在保留原 JSON 数据同时附带直接检查输出文本 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/ptc-runtime-node`](../ptc-runtime-node/README.zh.md) — 基于 Node 子进程的具体 `PtcRuntime` 实现。
- [`@game-agent/tool-executor-ptc`](../../core/tool-executor-ptc/README.zh.md) — 通过 `ctx.ptcRuntime` 执行 `run_code` 的核心消费方。
- [`@game-agent/sandbox`](../../sandbox/sandbox/README.zh.md) — `PtcRunRequest` 引用的 `SandboxExecutionPolicy` 与 `SandboxMode` 契约。
- [`@game-agent/attachment`](../../attachment/attachment/README.zh.md) — `PtcImage` 输出携带的 `ImageAttachmentRef` 定义。

-----

<a id="model-experience"></a>
## 模型体验

间接影响，通过 [`@game-agent/tool-executor-ptc`](../../core/tool-executor-ptc/README.zh.md) 等消费方将 `executionInstructions`、`output`（`text` / `image`）与 `PtcRunResult` 呈现给模型。

#### KV Cache 影响

无直接影响；本抽象服务定义自身不注入任何提示词段落或工具 schema。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

`@game-agent/ptc-runtime` 服务定义当前具备以下已验证约束：

- 仅提供抽象契约：profile 必须挂载 [`@game-agent/ptc-runtime-node`](../ptc-runtime-node/README.zh.md) 等具体实现，才能实际提供 `ctx.ptcRuntime`。
- 严格受限于无损 JSON 边界：`PtcBindingFunction` 参数与程序返回值必须能序列化为 `PtcJsonValue`（绑定返回值还允许 `PtcImage` 与 `PtcInspectableValue`），且绑定名称不得覆盖 `console`、`inspect`、`Image` 或 ECMAScript 保留字。
- 基类默认不提供状态保留与初始化器：除非有状态提供方覆盖，否则默认 `release()` 为空操作且 `registerEnvironmentInitializer()` 会抛出不支持异常。
- 中止时的在途绑定由调用方结算：触发 `PtcRunRequest.signal` 会立即终止程序等待并返回 `kind: 'abort'`，而已派发给宿主绑定的异步调用仍需调用方自行处理结算。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
