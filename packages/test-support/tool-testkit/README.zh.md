---
description: "用于在 Vitest 单元测试中定义与执行单个工具契约的测试夹具辅助库。"
kind: "package-library"
---

# @game-agent/tool-testkit

[English](README.md) | 中文

## 概述

`@game-agent/tool-testkit` 导出 `defineContentToolFixture`、`executeToolFixture` 与 `executeModelToolFixture`，用于在 Vitest 中直接调用已注册工具及内容夹具，而无需装配完整智能体轮次循环。各工具包借助它隔离断言模式校验、工具输出及面向模型的工具结果。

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

测试单个工具实现或面向模型的工具结果格式化器时选择 `@game-agent/tool-testkit`；若需验证跨轮次的多步循环调度，请改用 `@game-agent/agent-loop-testkit`。

### 入口点

通过 `defineContentToolFixture` 定义夹具，并使用 `executeToolFixture` 或 `executeModelToolFixture` 执行断言；夹具签名见 [`src/index.ts`](src/index.ts)。

```ts
import {
  defineContentToolFixture,
  executeToolFixture,
  executeModelToolFixture,
} from '@game-agent/tool-testkit'
```

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

全部夹具构造器与执行辅助函数均位于 [`src/index.ts`](src/index.ts)，并将工具校验与执行委托给 `@game-agent/tools`。

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 导出 `defineContentToolFixture`、`executeToolFixture` 与 `executeModelToolFixture` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [Core Tools 包](../../core/tools/README.zh.md) — 被测试的工具契约与注册表。
- [Agent Loop Testkit 包](../agent-loop-testkit/README.zh.md) — 多轮次循环桩脚手架。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `@game-agent/tool-testkit` 仅在单元测试内直接执行工具以在提示词组装前验证输出。

#### KV Cache 影响

单元测试级别的夹具调用运行在推理流程之外，不消耗模型 token 或 KV cache 条目。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 面向隔离的工具测试设计；完整轮次排序、取消与收件箱投递需使用 `@game-agent/agent-loop-testkit`。

### 开发备注

<a id="dev-note"></a>

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
