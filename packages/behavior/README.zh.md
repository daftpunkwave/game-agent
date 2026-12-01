---
description: "behavior 包分组：位于 packages/behavior/ 下的 agent 侧行为树（behavior tree）schema、校验、编辑、时段窗口计算与确定性步进执行器。"
kind: "package-group"
---

# `behavior/` — Agent 侧行为树

[English](README.md) | 中文

## 概述

`behavior` 包分组负责 agent（智能体）侧 `game-agent.tree/v1` 行为树（behavior tree）的定义、校验、不可变编辑、条件注册表、每日时段窗口计算与确定性步进执行器。调用方可用它编排带有界 AI（人工智能）决策节点和 blackboard（黑板）的反应式规则树，同时与游戏传输层和模型 SDK 保持解耦。由于 `behavior` 属于认知包分组，`pnpm check:boundaries` 禁止在此引入 Node.js I/O；所有时钟读取、收件箱查询、动作触发与决策均通过 `TreeHost` 流转。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

本分组仅包含负责定义和执行 `game-agent.tree/v1` 行为树的单个包。

| 包目录 | 类型 | 职责 |
|---|---|---|
| [`behavior-tree/`](behavior-tree/README.zh.md) | `package-library` | 版本化 `game-agent.tree/v1` JSON AST、校验器、不可变编辑、`ConditionRegistry`、时段窗口与 `TreeRunner` |

<a id="related-documentation"></a>
## 相关文档

- [行为树子系统](../../docs/subsystems/behavior-tree.zh.md) — 跨包不变量、边界约定与核心模块清单。
- [编写行为树](../../docs/cookbook/authoring-behavior-trees.zh.md) — JSON 示例与节点语义实操指南。
- [系统架构](../../docs/architecture.zh.md) — 行为树如何与入站网关、出站网关及 `DecisionEngine` 协作。

<a id="dev-note"></a>
## 开发备注

无。
