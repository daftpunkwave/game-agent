---
description: "ptc-runtime 包分组：抽象程序化工具调用（PTC）执行 seam（ctx.ptcRuntime）及其隔离的 Node 子进程实现（ptc-runtime-node）。"
kind: "package-group"
---

# `ptc-runtime/` — 程序化工具调用运行时

[English](README.md) | 中文

## 概述

`ptc-runtime/` 分组负责在针对宿主异步绑定命名空间执行模型编写的 TypeScript 程序，为程序化工具调用（PTC）提供运行载体。`@game-agent/ptc-runtime` 定义抽象的 `ctx.ptcRuntime` seam、无损 JSON 值与图片传递契约以及结构化失败分类；`@game-agent/ptc-runtime-node` 提供隔离的 Node 子进程运行实现，支持单次调用、REPL、作用域 REPL 与 VM Script 模式。在启用 `@game-agent/tool-executor-ptc`（`run_code`）时选用本分组。运行时自身不感知会话或工具注册表，消费方负责提供绑定函数并处理结果展示。

## 目录

- [包含的包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包含的包

本分组由两个包组成，将抽象 PTC 执行 seam 与具体 Node 子进程实现解耦：

| 包 | 服务 / 键 | 职责 |
|---|---|---|
| [`ptc-runtime/`](ptc-runtime/README.zh.md) | `ctx.ptcRuntime`（`PtcRuntime`） | 抽象 PTC 执行 seam、绑定与错误类契约、`PtcImage`、`PtcInspectableValue` 与 `PtcRunResult` 分类 |
| [`ptc-runtime-node/`](ptc-runtime-node/README.zh.md) | `NodePtcRuntime` | 受沙箱约束的 Node 子进程运行时，支持 `per-call`、`persistent-in-memory` 与 `vm-script` 模式 |

<a id="related-documentation"></a>
## 相关文档

- [执行与沙箱子系统](../../docs/subsystems/execution-and-sandbox.zh.md) — 介绍 `ctx.ptcRuntime`、`ctx.sandbox`、`ctx.sandboxPolicy` 与 `ctx.subprocess` 的协同关系。
- [核心子系统](../../docs/subsystems/core.zh.md) — 说明 `ctx.ptcRuntime` 的主要消费方 `@game-agent/tool-executor-ptc`。

<a id="dev-note"></a>
## 开发备注

无。
