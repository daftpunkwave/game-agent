---
description: "preset 包分组：声明式 Agent 能力预设行（agent-preset）、版本隔离注册表与会话绑定（agent-preset-registry）以及作用域人格提示词插件（persona）。"
kind: "package-group"
---

# `preset/` — Agent 预设与作用域人格设定

[English](README.md) | 中文

## 概述

`preset/` 分组管理在 Kernel YAML 中声明的命名 Agent 能力组合。`@game-agent/agent-preset` 声明预设插件行并延迟求值，`@game-agent/agent-preset-registry` 挂载作用域隔离的版本并在会话首轮前完成绑定，`@game-agent/persona` 则贡献作用域化的系统提示词前后缀覆盖段落。当部署需要向用户提供可选工具与提示词组合（例如 `standard` 或 `ptc`）时选用本分组。预设内部提供的服务必须隔离在各自作用域域内，不得泄漏到根域。

## 目录

- [包含的包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包含的包

本分组由三个包组成，分别承担预设 YAML 声明、版本隔离挂载以及可组合人格设定段落职责：

| 包 | 服务 / 插件 | 职责 |
|---|---|---|
| [`agent-preset/`](agent-preset/README.zh.md) | `AgentPreset`（`EntryGroup.key`） | 在 Kernel YAML 中声明预设定义行并注册到 `ctx.agentPresets` |
| [`agent-preset-registry/`](agent-preset-registry/README.zh.md) | `ctx.agentPresets`（`AgentPresetRegistry`） | 挂载隔离的预设版本、提供 `list`/`read`/`select` Remote 方法并维护 `agentPreset` 投影 |
| [`persona/`](persona/README.zh.md) | `persona`（`apply`） | 注册作用域隔离的 `deployment:persona-prefix` 与 `deployment:persona-suffix` 系统提示词段落 |

<a id="related-documentation"></a>
## 相关文档

- [会话与上下文子系统](../../docs/subsystems/session.zh.md) — 概述 `preset/` 如何与会话投影及 subagent 协同。
- [核心子系统](../../docs/subsystems/core.zh.md) — 说明 `ctx.agents`、`ctx.tools`、`ctx.systemPrompt` 与 `Scope` 隔离模型。
- [Kernel 入门](../../docs/kernel-primer.zh.md) — 介绍 `EntryGroup`、`Service` 与 fiber 销毁机制。

<a id="dev-note"></a>
## 开发备注

无。
