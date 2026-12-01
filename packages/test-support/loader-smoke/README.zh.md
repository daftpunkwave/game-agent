---
description: "用于启动示例配置并针对真实或模拟端点验证单轮智能体执行的冒烟测试脚手架。"
kind: "package-library"
---

# @game-agent/loader-smoke

[English](README.md) | 中文

## 概述

`@game-agent/loader-smoke` 提供 `runLoaderSmoke`、`runFixtureTurn`、`resolveExampleMode`、`resolveExampleLaunch`、`EXAMPLE_MODE_ENV` 与 `LOADER_SMOKE_TEST_TIMEOUT_MS`，用于验证打包后的 CLI/内核示例能够正常启动并完成夹具轮次。冒烟测试套件在发布或合并前调用它检测示例配置。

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

需要在示例启动验证套件中端到端测试 `examples/` 启动器时使用 `@game-agent/loader-smoke`；若需断言完整的多步 ACP 会话快照，请改用 `@game-agent/session-snapshot`。

### 入口点

在使用 `LOADER_SMOKE_TEST_TIMEOUT_MS` 配置的 Vitest 测试中调用 `runLoaderSmoke` 或 `runFixtureTurn`；选项与返回值契约参见 [`src/index.ts`](src/index.ts)。

```ts
import { runLoaderSmoke, resolveExampleMode } from '@game-agent/loader-smoke'
```

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

启动模式解析与单轮执行清晰拆分为 `src/` 下的两个模块。

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `LOADER_SMOKE_TEST_TIMEOUT_MS`、`EXAMPLE_MODE_ENV`、`resolveExampleMode`、`resolveExampleLaunch`、`runLoaderSmoke` |
| [`src/agent-turn.ts`](src/agent-turn.ts) | 执行单次冒烟轮次的 `runFixtureTurn` 实现 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [示例目录](../../../examples/README.zh.md) — 冒烟测试启动的示例包。
- [测试指南](../../../docs/testing.zh.md) — 仓库检查中的冒烟门禁要求。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `@game-agent/loader-smoke` 在冒烟测试中驱动已启动的示例配置，并不直接构建提示词或工具模式。

#### KV Cache 影响

冒烟运行通常针对本地模拟端点执行短单轮夹具，不管理长期 KV cache。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 超时预算依赖 `LOADER_SMOKE_TEST_TIMEOUT_MS` 且要求构建产物为最新状态（`pnpm build`）。

### 开发备注

<a id="dev-note"></a>

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
