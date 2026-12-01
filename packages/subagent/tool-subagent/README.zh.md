---
description: "面向模型的 subagent 委派工具（默认名 subagent），支持绑定提供方后端、预设白名单与可选子模型路由。"
kind: "package-reference"
---

# @game-agent/tool-subagent

[English](README.md) | 中文

## 概述

`@game-agent/tool-subagent` 通过 `inject = ['tools', 'subagents', 'systemPrompt']` 将面向模型的委派工具（默认名称 `subagent`）注册到配置指定的 `ctx.subagents` 提供方上。它支持预设白名单校验（`agentPreset`、`allowedAgentPresets`）、通过 `./model-selection-settings` 配置子模型路由选择（`SubagentModelSelectionConfig`）以及递归深度检查，并在加载期拒绝已移除的 `persona` 与 `toolFilter` 旧配置字段。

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

在组合配置（如 `@game-agent/base`）中需要允许模型向指定提供方（`spawn`、`fork`）发起子智能体委派时，启用 `@game-agent/tool-subagent`。同一作用域下挂载多个实例时只需分配互不冲突的 `toolName`。

### 最小配置

`@game-agent/tool-subagent`（`name = 'tool-subagent'`）必须在 [`src/index.ts`](src/index.ts) 中提供 `provider`，预设选择字段定义于 [`src/preset-selection.ts`](src/preset-selection.ts)：

```yaml
- id: tool-subagent
  name: '@game-agent/tool-subagent'
  config:
    provider: spawn
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `provider` | （必填） | 委派目标 `ctx.subagents` 提供方名称（例如 `spawn` 或 `fork`） |
| `toolName` | `'subagent'` | 向 `ctx.tools` 注册的模型侧工具名（多实例须唯一） |
| `agentPreset` | 继承父级 | 可选默认独立 agent 预设（仅适用于 `spawn`） |
| `allowedAgentPresets` | `undefined` | 非空预设白名单，向模型开放 `agent_preset` 选择参数 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

工具注册会根据目标提供方生命周期及预设/模型白名单状态（`./model-selection-settings`、`model-selection.ts`、`list-models.ts`）精确暴露参数 schema。调用发生时，先通过 `preflightChildLlmRoute` 预检请求的子模型路由、经 `SubagentPresetSelection` 校验预设权限，再将托管执行交给 `ctx.subagents.startActivation(...)`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件 `apply`（`name = 'tool-subagent'`）、`Config` 与 `subagent` 工具注册 |
| [`src/preset-selection.ts`](src/preset-selection.ts) | 实现 `SubagentPresetSelection`，校验 `agentPreset` / `allowedAgentPresets` |
| [`src/model-selection.ts`](src/model-selection.ts) | 规范化 `AllowedModelRoute` 与预检子模型路由 `preflightChildLlmRoute` |
| [`src/model-selection-settings.ts`](src/model-selection-settings.ts) | `./model-selection-settings`（`ctx.subagentModelSelection`）可选配置服务 |
| [`src/list-models.ts`](src/list-models.ts) | `registerListSubagentModels` 模型路由发现工具辅助 |
| [`src/model-selection-state.ts`](src/model-selection-state.ts) | 保留兼容性会话模型选择事件声明 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`subagent/`](../README.zh.md) — Subagent 后端与委派工具包组概览。
- [`@game-agent/subagent`](../subagent/README.zh.md) — 底层 `ctx.subagents` 编排接口与管理器。
- [`@game-agent/tool-subagent-control`](../tool-subagent-control/README.zh.md) — 同族子智能体列举、消息通信与中断控制工具。

-----

<a id="model-experience"></a>
## 模型体验

### 委派工具 schema（`toolName`）

#### 模型看到什么

模型在 `ctx.tools` 中看到已配置名称的委派工具（默认 `subagent`）；仅当配置了 `allowedAgentPresets` 或开启 `ctx.subagentModelSelection` 时，才额外呈现对应的预设选择或子模型路由参数。

#### Token 影响

向模型工具表新增一条约 200-350 token 的委派工具 schema，以及每次委派激活/结束返回的精简结构化结果。

#### KV Cache 影响

工具定义仅在提供方状态、允许预设列表或 `subagentModelSelection` 配置发生变化时刷新，常态轮次可稳定命中前缀缓存。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

配置校验与作用域挂载遵循明确约束：

- 若配置中仍传入已废弃的 `persona` 或 `toolFilter` 字段，加载期会直接报错拒绝（须改用 Agent Preset 与 `agentPreset`）。
- 同一作用域下挂载多个本插件实例时，必须使用不同的 `toolName`，否则会触发重复工具注册异常。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
