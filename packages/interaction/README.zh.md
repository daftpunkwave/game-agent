---
description: "interaction 包分组：用户审批、结构化澄清问答、动作卡片、人类斜杠命令与权限预设。"
kind: "package-group"
---

# `interaction/` — 用户交互、命令与审批

[English](README.md) | 中文

## 概述

`interaction` 分组承载 **game-agent** 的人机协同交互 seam 与编排工作流。包含作用域权限审批闸门（[`user-approval`](user-approval/README.zh.md)）、组合权限预设（[`permission-presets`](permission-presets/README.zh.md)）、人工提问服务与工具（[`user-questions`](user-questions/README.zh.md) 与 [`tool-ask-user`](tool-ask-user/README.zh.md)）、斜杠命令注册表（[`commands`](commands/README.zh.md)）以及回答后动作卡片（[`action-cards`](action-cards/README.zh.md)）。

## 目录

- [包列表](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包列表

`packages/interaction/` 下包含六个直属插件包：

| 包目录 | 服务键 | 职责 |
|---|---|---|
| [`action-cards/`](action-cards/README.zh.md) | `ctx.actionCards` | 解析回复末尾动作卡片围栏、持久化卡片状态并分派用户操作 |
| [`commands/`](commands/README.zh.md) | `ctx.commands` | 作用域隔离的人类命令注册表（`CommandRuntime`）与内置命令词元解析 |
| [`permission-presets/`](permission-presets/README.zh.md) | `ctx.permissionPresets` | 将沙箱模式与审批策略合并为统一预设（`workspace-write`、`danger-full-access`） |
| [`tool-ask-user/`](tool-ask-user/README.zh.md) | — | 注册面向模型的 `ask_user_question` 工具，支持 `legacy` 阻塞与 `timed` 续跑模式 |
| [`user-approval/`](user-approval/README.zh.md) | `ctx.approval` | 基于 `approval/request` 瀑布流的权限门控，支持 `ask`/`never` 策略与默认关闭失败 |
| [`user-questions/`](user-questions/README.zh.md) | `ctx.userQuestions` | 基于 `user-questions/request` 瀑布流的问答 seam 与持久化会话投影 |

<a id="related-documentation"></a>
## 相关文档

- [`packages/`](../README.zh.md) — 工作区包索引与分层规则。
- [`sandbox/`](../sandbox/README.zh.md) — 与 `permission-presets` 联动的沙箱策略分组。
- [会话与上下文子系统](../../docs/subsystems/session.zh.md) — 交互式审批、命令与上下文生命周期。

<a id="dev-note"></a>
## 开发备注

无。
