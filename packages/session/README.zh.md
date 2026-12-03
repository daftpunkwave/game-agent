---
description: "session 包分组：分版本会话格式编解码与迁移、JSONL/SQLite 持久化、检查点、投影缓存、遥测与工作目录。"
kind: "package-group"
---

# `session/` — 会话持久化、格式迁移、投影与遥测

[English](README.md) | 中文

## 概述

`session` 分组在 [`@game-agent/session`](../core/session/README.zh.md) 事件日志之上构建持久化、版本演化、增量状态投影、遥测导出与工作目录绑定。内部划分为：相邻版本格式与迁移编解码器（`session-format*`）、存储 seam 及 JSONL/SQLite 实现（`session-persistence*`、`session-checkpoint-policy`）、日志折叠投影（`session-projection*`、`session-stats`、`session-title`、`session-turn-outline`）、共用的运行事件投影（`session-run-events`）、引用控件（`message-quotes`）、OTLP 遥测（`session-telemetry*`）及 `working-directory`。

## 目录

- [包列表](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包列表

`packages/session/` 下包含二十个直属工作区包：

| 包目录 | 服务键 / 类型 | 职责 |
|---|---|---|
| [`message-quotes/`](message-quotes/README.zh.md) | 插件（`package-reference`） | 客户端选区引用控件与 Markdown 引用块渲染 |
| [`session-format/`](session-format/README.zh.md) | 工具库（`package-library`） | 纯流式相邻会话格式迁移链与目录引擎 |
| [`session-format-catalog/`](session-format-catalog/README.zh.md) | 工具库（`package-library`） | 构建期生成的官方格式编解码与全量迁移目录（`v0` → `v4`） |
| [`session-format-v0-to-v1/`](session-format-v0-to-v1/README.zh.md) | 工具库（`package-library`） | 冻结的 `v0` 编解码器与到共享结构 `v1` 的迁移 |
| [`session-format-v1-to-v2/`](session-format-v1-to-v2/README.zh.md) | 工具库（`package-library`） | 冻结的 `v1` 编解码器与助手流到 `v2` 的迁移 |
| [`session-format-v2-to-v3/`](session-format-v2-to-v3/README.zh.md) | 工具库（`package-library`） | 已发布 `v2` 编解码器与系统提示词/规范信封到 `v3` 的迁移 |
| [`session-format-v3-to-v4/`](session-format-v3-to-v4/README.zh.md) | 工具库（`package-library`） | 已发布 `v3` 编解码器与原生 tool-role 到 `v4` 的迁移 |
| [`session-persistence/`](session-persistence/README.zh.md) | `ctx.sessionPersistence`（`package-reference`） | 抽象持久会话存储 seam 与跨后端共享校验契约 |
| [`session-persistence-jsonl/`](session-persistence-jsonl/README.zh.md) | `ctx.sessionPersistence`（`package-reference`） | 按代文件组织、支持 `zstd` 压缩与跨进程租约锁的 JSONL 后端 |
| [`session-persistence-sqlite/`](session-persistence-sqlite/README.zh.md) | `ctx.sessionPersistence`（`package-reference`） | 支持旧版 JSONL 导入与组提交的 SQLite 事件帧存储后端 |
| [`session-checkpoint-policy/`](session-checkpoint-policy/README.zh.md) | 插件（`package-reference`） | 在模型调用、工具分发与步骤完成前后触发语义刷盘检查点 |
| [`session-projection/`](session-projection/README.zh.md) | `ctx.sessionProjections`（`package-reference`） | 供 UI 与上下文插件共享的可扩展会话日志增量折叠注册表 |
| [`session-projection-cache/`](session-projection-cache/README.zh.md) | `ctx.sessionProjectionCache`（`package-reference`） | 节流写入、支持跨重启快速加载的投影检查点持久缓存 |
| [`session-stats/`](session-stats/README.zh.md) | 插件（`package-reference`） | 注册全日志轮次计数与耗时统计投影单元 `sessionStats` |
| [`session-title/`](session-title/README.zh.md) | `ctx.sessionTitle`（`package-reference`） | 日志驱动的会话标题服务，带确定性回退与提供方注册 |
| [`session-turn-outline/`](session-turn-outline/README.zh.md) | 插件（`package-reference`） | 注册全日志轮次大纲索引投影单元 `turnOutline` |
| [`session-run-events/`](session-run-events/README.zh.md) | 库（`package-library`） | 把已提交事件纯函数式投影为有界运行事件，供 headless `--json` 与远程客户端共用 |
| [`session-telemetry/`](session-telemetry/README.zh.md) | `ctx.sessionTelemetry`（`package-library`） | 会话事件采集、脱敏及向上报后端移交的 seam |
| [`session-telemetry-otel/`](session-telemetry-otel/README.zh.md) | 插件（`package-reference`） | 基于 `ctx.otel` 经授权且受字节约束的 OpenTelemetry HTTP 日志通道 |
| [`working-directory/`](working-directory/README.zh.md) | `ctx.workingDirectory`（`package-reference`） | 会话专属工作目录持久化、访问控制策略与模型上下文注入 |

<a id="related-documentation"></a>
## 相关文档

- [`packages/`](../README.zh.md) — 工作区包索引与分层规则。
- [`session-query/`](../session-query/README.zh.md) — 会话历史聚合查询与 SQLite FTS5 全文检索。
- [会话与上下文子系统](../../docs/subsystems/session.zh.md) — 持久化、迁移与投影生命周期全貌。

<a id="dev-note"></a>
## 开发备注

无。
