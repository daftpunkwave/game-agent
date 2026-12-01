---
description: "在助手回复下方呈现动作卡片：提供围栏代码块解析、会话投影状态、技能暴露与远程动作分派（ctx.actionCards）。"
kind: "package-reference"
---

# @game-agent/action-cards

[English](README.md) | 中文

## 概述

`@game-agent/action-cards` 提供 `ctx.actionCards`（`ActionCards`）服务，允许插件在助手回复末尾渲染结构化交互动作卡片。该包从 `action-card` 围栏代码块中提取卡片提案（`fence.ts`），借助会话投影恢复决策与状态（`actionCardProjection`），并经 `./typert` 与 `./remote` 暴露视图与操作分派（`act`）接口。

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

当插件需要在回复下方呈现可点击确认按钮或后续操作卡片，并要求在断线重连后保留决策记录及通过 `remoteAccess` 校验权限时，选用 `@game-agent/action-cards`。

### 最小配置

`@game-agent/action-cards` 声明 `inject = ['agents', 'sessionProjections', 'remoteAccess']`，并在 [`src/index.ts`](src/index.ts) 中提供易变布尔开关 `enabled`（默认 `true`）：

```yaml
- id: action-cards
  name: '@game-agent/action-cards'
  config:
    enabled: true
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `enabled` | `true` | 控制各卡片类型注册的 `skillProvider` 是否出现在后续技能目录中（运行时可热切换） |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

各类插件向 `ActionCards` 注册 `ActionCardKind` 处理器以及可选的技能说明 `skillProvider`。`actionCardFences`（`fence.ts`）从模型输出的 Markdown 中抽取 `action-card` 代码块，`projection.ts` 将卡片提案和 `action-cards/decision` 记录折叠为可回放的 `ActionCardState`，而 `act()` 在处理用户交互的同时安全容忍关联插件的并发卸载排空。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `ActionCards` 服务（`ctx.actionCards`）、`Config`（`enabled`）与类型注册/远程分派 |
| [`src/fence.ts`](src/fence.ts) | `ACTION_CARD_FENCE` 与 `actionCardFences` 围栏卡片块解析器 |
| [`src/projection.ts`](src/projection.ts) | `actionCardProjection` 会话日志折叠投影 |
| [`src/types.ts`](src/types.ts) | 客户端安全的 `ActionCardProposal`、`ActionCardView` 与 `ActionCardResult`（`./types`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`interaction/`](../README.zh.md) — 交互插件包组概览。
- [`@game-agent/session-projection`](../../session/session-projection/README.zh.md) — 驱动 `ActionCardState` 状态恢复的投影注册表。
- [`@game-agent/api-remote-access`](../../api/remote-access/README.zh.md) — 校验远程卡片操作权限的访问控制服务。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响；启用 `enabled` 时各卡片种类可通过 `skillProvider` 向模型暴露卡片语法说明。关闭 `enabled` 会从技能目录中隐藏这些说明，但仍会将模型已输出的 `action-card` 代码块渲染为卡片。

#### KV Cache 影响

本包不在消息历史中插入每轮动态块；开关 `enabled` 仅影响技能目录变更时的技能列表描述。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

卡片交互与技能可见性遵循明确边界：

- 关闭 `enabled` 仅阻止新技能加载和列举，不会剥离模型仍直接输出在正文中的 `action-card` 围栏块。
- 依赖 `ctx.agents`、`ctx.sessionProjections` 与 `ctx.remoteAccess` 共同挂载。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
