---
description: game-agent 的应用宿主循环、命令行引导、profile 组合、实时配置编辑与热重载（HMR）。
kind: package-group
---

# boot

[English](README.md) | 中文

## 概述

`boot` 包组涵盖进程启动、profile 解析、命令行接线、运行时调度以及动态插件维护。`@game-agent/app-boot` 负责解析 profile、加载分层环境变量、生成配置模式并挂载内核 loader 树；`@game-agent/cmdline` 负责桥接 `commander` 参数解析与标准输入关闭退出钩子。在运行时，`@game-agent/app` 托管活跃的 agent（智能体）调度器，`@game-agent/config-editor` 持久化加锁的 YAML profile 修改，而 `@game-agent/hmr` 实现本地插件原地热重载。

## 目录

- [包列表](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>

## 包列表

| 包名 | 职责 | 入口 |
|---|---|---|
| [`@game-agent/app`](app/README.zh.md) | `GameAgentHost` 服务、`AgentScheduler` 单飞调度循环与 `createAppContext` 工厂 | [app](app/README.zh.md) |
| [`@game-agent/app-boot`](app-boot/README.zh.md) | Profile 解析、分层 `.env` 加载、启动条目审计与配置模式生成 | [app-boot](app-boot/README.zh.md) |
| [`@game-agent/cmdline`](cmdline/README.zh.md) | 命令行参数注入（`ctx.cmdlineArgs`）、就绪/退出回调及 stdin-EOF 退出钩子 | [cmdline](cmdline/README.zh.md) |
| [`@game-agent/config-editor`](config-editor/README.zh.md) | 带文件锁、补丁对账与自动回滚的 YAML profile 配置编辑器 | [config-editor](config-editor/README.zh.md) |
| [`@game-agent/hmr`](hmr/README.zh.md) | 基于文件监视的插件热模块替换与工作区重载协调 | [hmr](hmr/README.zh.md) |

-----

<a id="related-documentation"></a>

## 相关文档

- [包组总览](../README.zh.md)
- [系统架构总览](../../docs/architecture.zh.md)
- [内核入门指南](../../docs/kernel-primer.zh.md)

-----

<a id="dev-note"></a>

## 开发备注

<details>
<summary>开发者说明</summary>

无。

</details>
