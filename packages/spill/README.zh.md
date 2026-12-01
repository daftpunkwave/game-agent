---
description: "spill 包分组：抽象 spill 存储 seam、本地文件系统后端与基于 token 预算的工具结果保留策略。"
kind: "package-group"
---

# spill/ — Spill 存储与输出保留

[English](README.md) | 中文

## 概述

`spill/` 包分组在不丢失完整数据的前提下，将超限工具输出与跨会话引用文本移出活跃提示词窗口。`@game-agent/spill` 定义抽象 `ctx.spillStore` Service Definition（`SpillStore`），`@game-agent/spill-local` 实现仅归属用户可读写的文件系统存储与启动过期清理，而 `@game-agent/spill-policy` 拦截超限工具结果及 PTC（程序化工具调用）调度日志，将其替换为头尾预览与可检索定位符。保留策略采用尽力而为语义：当存储后端或计价器缺失时，原始内联输出将保持原样。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

三个包分别承担存储 seam、本地后端与 token 预算策略插件的职责：

| 包目录 | 角色 / 键 | 职责 |
|---|---|---|
| [`spill/`](spill/README.zh.md) | `ctx.spillStore` | 抽象 `SpillStore` 服务约定及 `SpillRef` / `SaveTextSpill` 类型 |
| [`spill-local/`](spill-local/README.zh.md) | `LocalSpillStore`（`ctx.spillStore`） | 会话隔离的私有本地文件存储（`0700`/`0600`）与启动期年龄清扫 |
| [`spill-policy/`](spill-policy/README.zh.md) | `spill-policy` | 基于 `tools/post-execute` 与 `tools/ptc-dispatch-log` 的 token 预算保留插件 |

<a id="related-documentation"></a>
## 相关文档

- [执行与沙箱子系统](../../docs/subsystems/execution-and-sandbox.zh.md) — 在执行体系中定位 spill 存储与文件系统、Shell、PTC 及后台任务包的关系。
- [`@game-agent/output-retention`](../util/output-retention/README.zh.md) — `@game-agent/spill-policy` 使用的省略提示格式化原语。
- [`@game-agent/session-reference`](../context/session-reference/README.zh.md) — 保存超限跨会话引用文本时消费 `ctx.spillStore`。
- [工作区包分组](../README.zh.md) — 仓库分组布局与边界规则。

<a id="dev-note"></a>
## 开发备注

无。
