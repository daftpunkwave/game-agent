---
description: "挂载在 agent loop 请求恢复扩展点上的按提供方持久化 LLM 重试策略插件。"
kind: "package-reference"
---

# @game-agent/llm-retry

[English](README.md) | 中文

## 概述

`@game-agent/llm-retry` 将瞬时故障自动重试能力挂载到 `@game-agent/agent` 的请求恢复扩展点上（`inject = ['agents', 'sessionProjections']`）。它从 `ctx.llm` 读取各个模型提供方专属的 `RetryPolicy`，通过会话投影（`llmRetry`）在发起可取消退避等待前持久化以 `RetryId` 关联的重试链状态，并在自身配置中明确禁止误填 `retryPolicy` 字段。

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

在 agent loop 运行环境中启用 `@game-agent/llm-retry`，使限流、短时断连或可重试的 `LlmFailure` 故障能原地恢复而不会中断整个对话轮次。具体的 `retryPolicy` 参数应配置在各模型提供方插件行下，而非本插件。

### 最小配置

`@game-agent/llm-retry`（`name = 'llm-retry'`）在 [`src/index.ts`](src/index.ts) 中强制要求空配置并拒绝包括 `retryPolicy` 在内的未知键：

```yaml
- id: llm-retry
  name: '@game-agent/llm-retry'
  config: {}
```

配置校验见 [`src/index.ts`](src/index.ts)，`LlmRetryEventData` 与 `LlmRetryStartedEventData` 会话事件类型（`./types`）见 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

重试规则交由 `ctx.llm.providerRetryPolicy(...)` 按具体路由分别裁决（支持有限次 `normal` 或带抖动无限退避 `always` 模式）。插件通过注册 `llmRetry` 会话投影在进入等待前持久化每一次重试记录，并在 `step/start` 或 `turn/end` 事件到来时自动清空当前重试上下文，兼顾断点恢复与幂等性。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件 `apply`（`name = 'llm-retry'`）、空 `Config` 守卫、恢复扩展点与投影定义 |
| [`src/brand.ts`](src/brand.ts) | 标记同一重试链条尝试次数的品牌化 `RetryId` |
| [`src/types.ts`](src/types.ts) | 扩展会话事件的 `LlmRetryEventData` 与 `LlmRetryStartedEventData`（`./types`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`llm/`](../README.zh.md) — LLM 运行时与重试插件包组概览。
- [`@game-agent/llm`](../llm/README.zh.md) — 定义 `RetryPolicySchema`、`LLM_FAILURE_CODES` 与 `providerRetryPolicy`。
- [`@game-agent/agent-loop`](../../core/agent-loop/README.zh.md) — 驱动请求恢复钩子的核心智能体循环。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响；插件在失败原地透明重发相同请求，避免瞬时网络错误直接打断轮次或在会话历史中残留下游报错消息。

#### KV Cache 影响

重试直接复发完全相同的请求消息与参数配置，可最大程度命中模型服务端的 KV Cache 前缀。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

策略归属与作用域边界严格限定：

- 自身 `Config` 不接受任何字段，传入 `retryPolicy` 会报错提示将其挪至对应提供方配置下。
- 依赖 `ctx.agents` 与 `ctx.sessionProjections`，仅覆盖 `@game-agent/agent-loop` 对话循环，不作用于行为树中的单次无状态 `DecisionEngine` 决策。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
