---
description: "声明式 Agent 预设注册表（ctx.agentPresets）：挂载版本隔离的插件子树、绑定 agent 与子作用域、限制仅在空白会话期间切换预设并暴露 Typert Remote 方法。"
kind: "package-reference"
---

# @game-agent/agent-preset-registry

[English](README.md) | 中文

## 概述

`@game-agent/agent-preset-registry` 提供 `ctx.agentPresets`（`AgentPresetRegistry`），用于注册、挂载、巡检和选择声明式 Agent 能力预设。每个预设都会在独立 `Scope` 版本（`Generation`）中激活子插件列表，使多个运行中 Agent 共享同一挂载树，并在预设热更新时保留旧版本直至所有使用者释放。当部署需要为不同会话或 subagent 提供可选的工具与提示词组合时选用本包。会话一旦开启首轮即锁定当前预设（`agent-preset/locked`），且预设内部服务必须隔离在独立域内。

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

挂载 `@game-agent/agent-preset-registry` 即可管理通过 [`@game-agent/agent-preset`](../agent-preset/README.zh.md)、`ctx.agentPresets.register()` 或 `npcPresets` 声明的预设。注册表为新建 Agent 绑定预设，并提供 `agentPreset` 会话投影及 Typert Remote 接口（`list`、`read`、`select`、`tools`、`availableTools`）。

### 何时选用

凡是需要让 Agent 按名选择能力组合（`standard`、`ptc`、`minimal`、`kernel` 或自定义预设）而非共用同一套全局插件栈时，选用 `@game-agent/agent-preset-registry`。客户端代码可导入 `@game-agent/agent-preset-registry/types` 获取 `AgentPresetRoster`、`AgentPresetDocument`、`RemoteErrorDetailsMap` 与 `SessionProjectionMap.agentPreset`，或导入 `@game-agent/agent-preset-registry/display` 使用 `isBuiltInPreset` 与 `presetDisplayText`。

### 最小配置

挂载注册表并指定必填的默认预设标识 `default`：

```yaml
- id: agent-presets
  name: '@game-agent/agent-preset-registry'
  config:
    default: standard
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `default` | `string` | 必填 | 调用方未指定预设时使用的部署级默认预设 id |
| `selectedDefault` | `Volatile<string \| undefined>` | `undefined` | 可选的用户级默认预设覆盖值，由 `defaultId` 读取 |
| `npcPresets` | `Volatile<Record<string, NpcPresetProfile>>` | `{}` | 由以 `npc-` 开头的 ID 索引的 NPC 预设 |

在 Web profile 的 **设置 → Agent 预设** 中，可为单个 NPC 或一类 NPC 创建预设。可配置目标、人设、执行模式，以及可选的模型、权限预设和允许使用的工具。应用不同的 NPC 预设会创建新会话，并为该会话设置模型和权限。显式留空工具清单时，NPC 无法使用任何实际工具能力。`availableTools(preset)` 不创建 Agent，而是读取当前预设持有的作用域，应用该作用域的工具限制与同名覆盖，并在读取后释放引用。结果描述已注册能力，不代表当前步骤已启用或已获执行许可。省略 `model` 时继承宿主的模型选择；显式覆盖必须同时包含提供商和模型标识。

<a id="composing-a-child-agent"></a>
### 组合子 agent

顶层新建 Agent 通过 `await ctx.agentPresets.mount(agentCtx, presetId)` 绑定当前预设版本；而子 agent 或 subagent 通过 `ctx.agentPresets.composeFrom(childCtx, parentCtx)` 直接继承父级所持有的精确版本，从而保证即便预设定义随后重载，父子也始终运行一致的工具与提示词定义。在首轮开始前切换空白会话预设时，调用方应使用 `await ctx.agentPresets.select(agent, presetId)`，该方法会追加 `'agent-preset/selected'` 事件、触发 `tools/change`，并在 kernel 事件总线上广播 `'agent-preset/selected'`。

`AgentPresetRegistry` 实现见 [`src/index.ts`](src/index.ts)，Remote 与会话声明见 [`src/types.ts`](src/types.ts)，`agentPresetProjectionDefinition` 见 [`src/session.ts`](src/session.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明版本引用计数、域隔离检查、激活诊断与投影折叠机制；公开接口用法见 [使用本包](#use-this-package)。

### 设计概念

`AgentPresetRegistry` 声明注入 `['loader', 'sessionProjections', 'agents']`，向 `ctx.sessionProjections` 注册 `agentPresetProjectionDefinition`（`key: 'agentPreset'`、`stateVersion: 1`），并在存在可选 `settings` 服务时调用 `settings.configure({ auto: false }, ctx.fiber)` 避免自身出现在自动生成的设置页中。调用 `register(definition)` 时会创建新 `Scope`，通过 `mountPreset()` 挂载内存态 `PresetTree extends EntryTree`，经 `auditRows()` 与 `leakedServices()` 校验子条目并拒绝任何向根域泄漏服务的预设（`Preset services require isolate realms: ...`）；挂载失败不会阻断宿主启动，而是将诊断写入 `broken` 字段。每个 `Generation` 通过 `users` 引用计数追踪 `mount()`、`composeFrom()` 与 `acquireScope()` 的持有者，仅当版本已退役且引用计数归零时才释放其作用域。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `AgentPresetRegistry` 服务、Remote 接口与作用域绑定 |
| [`src/definition.ts`](src/definition.ts) | `PresetDefinition` 类型与 `entryListProblem()` 递归 YAML 条目校验 |
| [`src/preset.ts`](src/preset.ts) | `AgentPreset` 摘要结构与 `Config` 接口 |
| [`src/npc-profile.ts`](src/npc-profile.ts) | NPC 预设模式及其作用域内的提示词和工具策略 |
| [`src/mount.ts`](src/mount.ts) | `PresetTree`、`mountPreset()`、`auditRows()`、`leakedServices()` 与 `serviceForMount()` |
| [`src/session.ts`](src/session.ts) | `agentPresetProjectionDefinition`（`agentPreset` 投影）与 `'agent-preset/selected'` 会话事件类型 |
| [`src/composition-inventory.ts`](src/composition-inventory.ts) | `definitionComposition()`、`mountedCompositionRows()` 与 `activeCompositionModules()` |
| [`src/display.ts`](src/display.ts) | 纯函数 `isBuiltInPreset()` 与内置预设文案字典查找 `presetDisplayText()` |
| [`src/types.ts`](src/types.ts) | 客户端安全的列表/文档负载、`RemoteErrorDetailsMap` 与 `agent-preset/selected` 事件声明 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/agent-preset`](../agent-preset/README.zh.md) — 用于在 YAML 中声明 `PresetDefinition` 的条目插件。
- [`@game-agent/scope`](../../core/scope/README.zh.md) — 隔离预设版本及其父作用域绑定所依赖的作用域层级原语。
- [`@game-agent/session-projection`](../../session/session-projection/README.zh.md) — 托管 `agentPresetProjectionDefinition` 的投影注册表。
- [`@game-agent/subagent`](../../subagent/subagent/README.zh.md) — 在恢复子 agent 组合时消费 `agentPresets` 与 `agentPreset` 会话日志投影。

-----

<a id="model-experience"></a>
## 模型体验

间接影响，通过各预设版本在隔离作用域内挂载的工具与提示词段落体现，并在会话开启首轮后锁定组合。

#### KV Cache 影响

一旦会话进入首轮（`openTurnStartSeq !== null || lastTurn > 0`），`select()` 会以 `agent-preset/locked` 拒绝切换，从而保证后续轮次的工具 schema 与系统提示词前缀保持不变以复用 KV Cache。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

`@game-agent/agent-preset-registry` 当前存在以下已验证的约束：

- 必须启用隔离域：`mountPreset()` 会拒绝任何向根域提供服务的子插件预设（`Preset services require isolate realms: ...`）。
- 仅限空白会话窗口切换：`select()` 支持在首轮开始前切换常规预设。涉及 NPC 预设的切换须创建新会话。
- `PresetTree` 为内存只读树：`PresetTree.commit` 为空操作，`readDocument()` 仅导出 YAML 供查看，持久化修改须通过 profile 配置编辑器完成。
- 等待宿主收敛的死锁约束：当存在挂起行时，`diagnostic()` 会等待 `this.owner.loader.await()`，因此调用方不得在宿主 Loader 行自身的激活钩子内同步读取预设诊断。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
