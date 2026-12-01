---
description: "compaction 包分组：与后端无关的压缩 seam、LLM 摘要后端、图片卸载、工具结果裁剪及 /compact 命令。"
kind: "package-group"
---

# `compaction/` — 上下文压缩与裁剪

[English](README.md) | 中文

## 概述

`compaction` 分组在保持可回放性与 `session.surface` 工具调用配对平衡的前提下，缩减不断增长的会话历史。该组将与后端无关的压缩（compaction）服务 seam（`@game-agent/compaction`）与自动及手动 LLM（大语言模型）摘要（`@game-agent/compaction-basic`）、无模型工具结果截断（`@game-agent/compaction-tool-result-pruner`）、请求图片卸载（`@game-agent/compaction-image-offload`）及人工 `/compact` 命令（`@game-agent/command-compact`）解耦。`compaction/*` 持久化日志事件不进入派生表面，而 `replace` 变更会将旧节点替换为检查点或裁剪后的负载。

## 目录

- [包含的包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包含的包

可挂载 `@game-agent/compaction-basic` 作为默认 `ctx.compaction` 提供方，按需搭配裁剪器、图片卸载器与 `/compact` 命令，或自行继承 `CompactionEngine`：

| 包目录 | 入口 / `ctx` 键 | 职责 |
|---|---|---|
| [`compaction/`](compaction/README.zh.md) | `ctx.compaction`（`CompactionEngine`） | 抽象压缩 seam、`compaction/*` 日志词汇表、`compactCheckpointSource` 与工具配对边界校验 |
| [`compaction-basic/`](compaction-basic/README.zh.md) | `BasicCompactionEngine` | 基于 token 计量的压力、模型切换、溢出恢复与 `/compact` LLM 摘要后端 |
| [`compaction-image-offload/`](compaction-image-offload/README.zh.md) | `compaction-image-offload` | 持久化的 `image/offload` 投影及面向 `IMAGE_OFFLOAD_REQUIRED` 的恢复监听插件 |
| [`compaction-tool-result-pruner/`](compaction-tool-result-pruner/README.zh.md) | `ctx.toolResultPruner` | 无模型的首/中/尾按 Unicode 码点裁剪超限 `tool/result` 节点服务 |
| [`command-compact/`](command-compact/README.zh.md) | `command-compact` | 面向人工交互的 `/compact` 斜杠命令，委托调用 `ctx.compaction.compactNow` |

<a id="related-documentation"></a>
## 相关文档

- [会话与上下文子系统](../../docs/subsystems/session.zh.md) — 持久化、投影缓存、压缩与上下文组装的跨包视图。
- [`@game-agent/session`](../core/session/README.zh.md) — 仅追加会话日志、`SessionSurface` `replace` 语义与回放校验。
- [`@game-agent/token-meter`](../llm/token-meter/README.zh.md) — 供压力选区与裁剪影子定价使用的统一 token 计量（`ctx.tokenMeter`）。
- [`@game-agent/commands`](../interaction/commands/README.zh.md) — 托管 `/compact` 的斜杠命令注册表。

<a id="dev-note"></a>
## 开发备注

无。
