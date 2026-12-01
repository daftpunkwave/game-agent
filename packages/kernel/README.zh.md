---
description: "kernel 包分组：位于 packages/kernel/ 下的响应式 Context 微内核、基础工具集、声明式 Schema、YAML 引入、插件加载器、HMR、控制台日志与定时器。"
kind: "package-group"
---

# `kernel/` — 响应式微内核与插件加载器

[English](README.md) | 中文

## 概述

`kernel` 包分组实现仓库内置的响应式微内核，负责组合 **game-agent** 各类服务、插件、配置 schema 与热重载流程。`@game-agent/kernel`、`@game-agent/kit` 与 `@game-agent/schema` 构成核心库底座（`Context`、`Service`、fiber、`Events` 强类型事件总线、`ctx.effect()` 可逆资源作用域与 `Schema` 校验）。`@game-agent/kernel-loader`、`@game-agent/kernel-include`、`@game-agent/kernel-group`、`@game-agent/kernel-hmr`、`@game-agent/kernel-logger-console` 与 `@game-agent/kernel-timer` 则提供声明式配置树、YAML `$include`/补丁叠层、HMR（热模块替换）、控制台日志导出与绑定生命周期的定时器。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

本分组包含九个包，清晰区分纯基础库与加载器、配置及运行时服务插件。

| 包目录 | 类型 | 职责 |
|---|---|---|
| [`kernel/`](kernel/README.zh.md) | `package-library` | `Context`、`Service`、fiber、`inject`、强类型 `Events` 与 `ctx.effect()` 作用域 |
| [`kit/`](kit/README.zh.md) | `package-library` | `compareCodeUnits`、二进制/深拷贝/深度相等、`Time` 与 `Volatile` 快照工具 |
| [`schema/`](schema/README.zh.md) | `package-library` | 声明式 `Schema` 校验、默认值、`volatile()` 引用与 schema 元数据 |
| [`group/`](group/README.zh.md) | `package-reference` | 在配置树中挂载嵌套子条目的 `Group` 插件 |
| [`loader/`](loader/README.zh.md) | `package-reference` | `ctx.loader`（`Loader`）条目树、上下文修补、易变配置热更新与隔离域 |
| [`include/`](include/README.zh.md) | `package-reference` | `Include` YAML 文件引入、叠层补丁、`!!js` 节点与原子落盘 |
| [`hmr/`](hmr/README.zh.md) | `package-reference` | `ctx.hmr`（`Hmr`）开发态模块热重载与依赖回滚 |
| [`logger-console/`](logger-console/README.zh.md) | `package-reference` | 面向 Node.js 与浏览器的格式化控制台日志导出器 `ConsoleExporter` |
| [`timer/`](timer/README.zh.md) | `package-reference` | 绑定 fiber 生命周期的 `ctx.timer`（`TimerService`）定时器与节流防抖 |

<a id="related-documentation"></a>
## 相关文档

- [微内核子系统](../../docs/subsystems/kernel.zh.md) — 子系统概览与核心生命周期保障。
- [微内核入门](../../docs/kernel-primer.zh.md) — 插件编写范式、`Service`、`inject` 与 `ctx.effect`。
- [工作区包总览](../../packages/README.zh.md) — 仓库分层依赖规则（`kernel` 组仅能依赖同组包）。

<a id="dev-note"></a>
## 开发备注

无。
