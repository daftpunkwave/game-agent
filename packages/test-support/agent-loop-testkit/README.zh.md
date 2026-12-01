---
description: "用于在没有真实 LLM 提供方或完整游戏传输的情况下隔离运行智能体循环测试的测试夹具与服务桩。"
kind: "package-library"
---

# @game-agent/agent-loop-testkit

[English](README.md) | 中文

## 概述

`@game-agent/agent-loop-testkit` 提供 Vitest 夹具与依赖桩（`mountAgentLoopTestDependencies`、`mountAgentLoopTestRig`、`createInboxStub`、`unsupportedInbox`、`unsupportedModel` 与 `provideWorkingDirectoryFixture`），用于隔离测试 `@game-agent/agent-loop`。测试套件通过它在轻量级内核容器中挂载确定性的收件箱、模型与工作目录依赖。本包仅用于测试，不导出生产运行时插件。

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

当测试 `@game-agent/agent-loop` 或直接构建于轮次循环之上的包，并需要精确控制收件箱输入、模拟模型流与临时工作目录时，使用 `@game-agent/agent-loop-testkit`。

### 入口点

在测试准备阶段调用 `mountAgentLoopTestRig(root)`（或 `mountAgentLoopTestDependencies`）将服务桩装配进全新内核容器；具体参数与返回类型参见 [`src/index.ts`](src/index.ts)。

```ts
import { mountAgentLoopTestRig, createInboxStub } from '@game-agent/agent-loop-testkit'
```

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

各测试依赖拆分在独立模块中，便于调用方组合完整脚手架或按需使用单个桩。

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 导出 `mountAgentLoopTestDependencies`、`mountAgentLoopTestRig` 并重导出桩构造器 |
| [`src/inbox.ts`](src/inbox.ts) | 实现 `createInboxStub` 与 `unsupportedInbox` |
| [`src/model.ts`](src/model.ts) | 实现 `unsupportedModel` 与模型桩辅助函数 |
| [`src/working-directory-fixture.ts`](src/working-directory-fixture.ts) | 实现用于隔离工作区路径的 `provideWorkingDirectoryFixture` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [Core Agent Loop 包](../../core/agent-loop/README.zh.md) — 被测试的运行时。
- [测试指南](../../../docs/testing.zh.md) — 仓库测试布局与夹具约定。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `@game-agent/agent-loop-testkit` 仅作为测试脚手架提供模型与收件箱桩，并不构造实时提示词。

#### KV Cache 影响

测试桩绕过在线提供方推理，对生产环境 KV cache 无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 仅面向 `test` 环境设计；生产运行时必须挂载真实的 `llm`、`inbox` 与 `workingDirectory` 服务。

### 开发备注

<a id="dev-note"></a>

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
