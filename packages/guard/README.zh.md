---
description: "guard 包分组：提供打破重复工具调用循环的提醒守卫与协作式工具超时控制。"
kind: "package-group"
---

# `guard/` — 智能体工具调用守卫

[English](README.md) | 中文

## 概述

`guard/` 包分组提供可选的 kernel（插件内核）插件，用于在 agent loop（智能体循环）中约束工具执行异常，而无需修改具体工具实现。其中 `@game-agent/repeat-tool-reminder` 检测同一 agent 连续发起的完全相同工具调用，并在决策结果上前置递增提醒上下文；`@game-agent/tool-call-timeout-policy` 则包封 `tools/execute`，通过 `AbortSignal` 协作式地执行工具声明的 `timeoutMs` 预算。两者均不保存持久化状态，也不替代安全边界；它们各自在 `Context` 上挂载事件监听，并在 fiber 释放时自动清理。

## 目录

- [包含的包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包含的包

`packages/guard/` 下的每个包均导出一个 kernel 函数插件，分别作用于工具生命周期的不同钩子：

| 包目录 | 插件名称 | 职责 |
|---|---|---|
| [`repeat-tool-reminder/`](repeat-tool-reminder/README.zh.md) | `repeat-tool-reminder` | 按 agent 追踪连续相同模型直发调用，在 `tools/post-execute` 上前置提示消息 |
| [`timeout-policy/`](timeout-policy/README.zh.md) | `timeout-policy` | 在 `tools/execute` 期间将 `timeoutMs` 截止信号注入 `exec.signal`，超时后返回 `TOOL_TIMEOUT` |

<a id="related-documentation"></a>
## 相关文档

- [模型接入子系统](../../docs/subsystems/llm.zh.md) — 模型适配器、重试策略、凭证管理以及守卫包在 agent loop 中的位置。
- [核心子系统](../../docs/subsystems/core.zh.md) — 工具注册表执行钩子（`tools/execute`、`tools/post-execute`）与轮次前钩子（`agent/pre-step`）。
- [Kernel 入门](../../docs/kernel-primer.zh.md) — 函数插件形式、`inject` 依赖声明与瀑布式事件（waterfall）监听机制。

<a id="dev-note"></a>
## 开发备注

无。
