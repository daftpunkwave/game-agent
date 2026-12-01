---
description: "context 包分组：工作区指令加载、@file 路径补全、跨会话快照引用与请求时钟上下文注入。"
kind: "package-group"
---

# context/ — 轮次与工作区上下文注入器

[English](README.md) | 中文

## 概述

`context/` 包分组提供可插拔的上下文注入能力，在不随意破坏静态系统提示词（system prompt）的前提下丰富 agent（智能体）请求信息。`@game-agent/agent-instructions` 加载并动态对账 `AGENTS.md` / `CLAUDE.md` 指令文件；`@game-agent/file-reference` 与 `@game-agent/file-reference-local` 负责仅包含路径的 `@file` 补全与模型指引；`@game-agent/session-reference` 将 `game-agent-session:` 引用解析为受字节预算约束的非可信快照；`@game-agent/time-context` 在符合条件的步骤追加节流后的持久化时间戳与浏览器时区说明。各插件均内置明确的字节、token 或频率上限以保护上下文窗口与缓存命中率。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

五个包分别覆盖指令发现、文件引用补全、跨会话回忆与墙上时钟上下文：

| 包目录 | 角色 / 键 | 职责 |
|---|---|---|
| [`agent-instructions/`](agent-instructions/README.zh.md) | `agent-instructions` | 按每条链路 UTF-8 字节上限加载基线及文件操作触发的 `AGENTS.md` / `CLAUDE.md` 指令 |
| [`file-reference/`](file-reference/README.zh.md) | `ctx.fileReferences` | 抽象 `FileReferenceService` seam、`@file` 词法与 `FILE_REFERENCE_PROMPT` |
| [`file-reference-local/`](file-reference-local/README.zh.md) | `LocalFileReferenceService`（`ctx.fileReferences`） | 有界工作区路径索引（`WorkspaceFileSearch`）与 `context:file-reference` 提示词分段 |
| [`session-reference/`](session-reference/README.zh.md) | `ctx.sessionReferenceResolver` | 将 `game-agent-session:` 引用解析为字节受限的非可信对话快照（snapshot）及 spill 转储文件 |
| [`time-context/`](time-context/README.zh.md) | `time-context` | 在满足间隔的步骤注入持久化时间采样、浏览器时区指引与流逝时长 |

<a id="related-documentation"></a>
## 相关文档

- [会话子系统](../../docs/subsystems/session.zh.md) — 展示上下文注入器与会话持久化、投影及压缩之间的协作关系。
- [`@game-agent/system-prompt`](../core/system-prompt/README.zh.md) — 文件引用指引所注册的宿主系统提示词分段注册表。
- [`@game-agent/spill`](../spill/spill/README.zh.md) — `@game-agent/session-reference` 在预览截断时可选消费的 spill 存储后端。
- [工作区包分组](../README.zh.md) — 仓库分组布局与边界规则。

<a id="dev-note"></a>
## 开发备注

无。
