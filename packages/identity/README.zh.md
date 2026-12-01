---
description: "identity 包分组：存放在 game-agent 主目录下的持久化匿名安装标识。"
kind: "package-group"
---

# `identity/` — 安装标识

[English](README.md) | 中文

## 概述

`identity` 分组提供持久化在 **game-agent** 主目录下的单机安装匿名标识。当前包含 [`@game-agent/anonymous-user-id`](anonymous-user-id/README.zh.md) 库，供遥测与诊断模块在不采集真实用户账号凭证的前提下获取稳定的本地安装 UUID。

## 目录

- [包列表](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包列表

`packages/identity/` 下包含一个直接工具库：

| 包目录 | 职责 |
|---|---|
| [`anonymous-user-id/`](anonymous-user-id/README.zh.md) | `@game-agent/anonymous-user-id` — 读写 `$GAME_AGENT_HOME/.anonymous-user-id` 的随机 UUID 辅助库 |

<a id="related-documentation"></a>
## 相关文档

- [`packages/`](../README.zh.md) — 工作区包索引与分层规则。
- [`telemetry/`](../telemetry/README.zh.md) — 结构化追踪与 OpenTelemetry 上报包组。

<a id="dev-note"></a>
## 开发备注

无。
