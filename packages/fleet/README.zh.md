---
description: "fleet 包分组：位于 packages/fleet/ 下的多 agent 档案注册表、版本化行为树模板、灰度发布、接管租约与审计存储。"
kind: "package-group"
---

# `fleet/` — 多 Agent 集群管理

[English](README.md) | 中文

## 概述

`fleet` 包分组以纯文本可对比的 JSON 文档（`game-agent.fleet/v1`）建模并持久化多 agent（智能体）部署状态。运维人员可用它批量创建 agent 档案、暂停或恢复账号、授予人工接管租约（takeover lease）、设置消费上限、发布不可变行为树（behavior tree）模板并推进灰度发布。特定游戏的运维指令与账号凭证均不在此分组内处理，而是由部署层与游戏适配器（adapter）负责。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

本分组包含单个库包，提供集群（fleet）数据模型、运维命令面与原子 JSON 存储。

| 包目录 | 类型 | 职责 |
|---|---|---|
| [`fleet/`](fleet/README.zh.md) | `package-library` | `FLEET_FORMAT` 文档模型、`Fleet` 运维命令接口、`rolloutBucket` 哈希计算与原子文件读写 |

<a id="related-documentation"></a>
## 相关文档

- [集群子系统](../../docs/subsystems/fleet.zh.md) — 数据模型不变量、FNV-1a 灰度发布与运维审计记录。
- [用户指南](../../docs/user/README.zh.md) — CLI（命令行界面）`game-agent fleet` 子命令与常用参数。
- [系统架构](../../docs/architecture.zh.md) — 集群档案与接管租约如何协同运行中的 agent。

<a id="dev-note"></a>
## 开发备注

无。
