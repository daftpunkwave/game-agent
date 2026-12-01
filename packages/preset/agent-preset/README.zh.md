---
description: "声明式 Kernel YAML 配置行（AgentPreset），将包含 id、展示字段与未求值子插件条目的预设定义提交至 ctx.agentPresets。"
kind: "package-reference"
---

# @game-agent/agent-preset

[English](README.md) | 中文

## 概述

`@game-agent/agent-preset` 提供用于在 Kernel YAML 中声明命名能力组合的 `AgentPreset` 服务插件。通过标记 `EntryGroup.key = true`，它保留子插件中的 `!!js` 表达式而不提前求值，直到 `@game-agent/agent-preset-registry` 在隔离作用域内实际挂载该预设。当需要在配置文件中定义可选 agent（智能体）预设而非在 TypeScript 代码中命令式注册时，选用本包。各子插件的具体校验由注册表在激活阶段执行，而非由本包装 schema 完成。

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

在配置文件中为每个可选预设添加一行 `@game-agent/agent-preset`，并与 `@game-agent/agent-preset-registry` 配合加载。

### 何时选用

需要在 profile YAML 补丁或根配置组合中声明预设时选用 `@game-agent/agent-preset`。若需在运行时动态注册或切换预设，请直接调用 [`@game-agent/agent-preset-registry`](../agent-preset-registry/README.zh.md) 上的 `ctx.agentPresets.register()`。

### 最小配置

在 Kernel YAML 中声明一行预设（`plugins` 中的每一项遵循标准 Kernel loader 条目语法）：

```yaml
- id: preset-minimal
  name: '@game-agent/agent-preset'
  config:
    id: minimal
    name: Minimal
    description: Lightweight preset without optional tools
    order: 3
    plugins:
      - name: '@game-agent/persona'
        config:
          prefix: 'You are a focused assistant.'
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `id` | `string` | 必填 | 注册到 `ctx.agentPresets` 的唯一预设标识 |
| `name` | `string` | `undefined` | 可选的界面展示名称 |
| `description` | `string` | `undefined` | 可选的单行预设说明 |
| `order` | `number` | `undefined` | 可选的预设列表数字排序权重 |
| `plugins` | `PresetDefinition['plugins']` | 必填 | 子 Kernel 插件配置列表（含可选 `id` 与 `!!js` `disabled` 的 `EntryOptions`） |

`Config` 与 `AgentPreset` 实现见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明子插件延迟求值与注册生命周期；用法见 [使用本包](#use-this-package)。

### 设计概念

`AgentPreset` 声明 `static inject = ['agentPresets']` 并设置 `static readonly [EntryGroup.key] = true`，指示 `@game-agent/kernel-loader` 将 `config.plugins` 保留为未求值的配置组，而不在根上下文中立即激活子条目或执行 `!!js` 表达式。在 `[Service.init]()` 中，服务 `yield` `this.ctx.agentPresets.register(this.config)` 返回的资源释放器。当 YAML 行被移除或更新时，该释放器会注销对应预设以停止后续选用，同时允许已绑定旧版本的运行中 Agent 继续执行直至释放。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `AgentPreset` 默认服务类、`EntryGroup.key` 标记与 `Config` schema |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/agent-preset-registry`](../agent-preset-registry/README.zh.md) — 必需的注册表服务，负责校验、挂载并提供已注册预设。
- [`@game-agent/persona`](../persona/README.zh.md) — `plugins` 中常用于声明作用域系统提示词前缀的子插件行。
- [`@game-agent/kernel-loader`](../../kernel/loader/README.zh.md) — 提供 `EntryGroup.key` 机制以延后子表达式求值至预设挂载时。

-----

<a id="model-experience"></a>
## 模型体验

间接影响，通过 [`@game-agent/agent-preset-registry`](../agent-preset-registry/README.zh.md) 在每个 Agent 隔离作用域内挂载 `plugins` 声明的工具与提示词插件。

#### KV Cache 影响

无直接影响；KV Cache 稳定性取决于 `plugins` 内的子插件，且在会话开始首轮后即保持固定。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

`@game-agent/agent-preset` 存在以下已验证的限制：

- 加载期仅做浅层 schema 校验：`AgentPreset.Config` 仅将 `plugins` 校验为 `z.array(z.any()).required()`，条目结构检查（`entryListProblem`）与子插件加载诊断均延后至 `AgentPresetRegistry.register()` 执行。
- 依赖 `ctx.agentPresets`：本服务激活前必须先在同一上下文中挂载 `@game-agent/agent-preset-registry`。
- 移除预设配置行不会中止或迁移已绑定该版本并仍在运行中的 Agent。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
