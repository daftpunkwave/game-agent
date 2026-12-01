---
description: "telemetry 包分组：结构化追踪记录/接收器与独立 OpenTelemetry OTLP 日志导出通道。"
kind: "package-group"
---

# `telemetry/` — 结构化追踪与 OpenTelemetry 通道

[English](README.md) | 中文

## 概述

`telemetry/` 包分组将 **game-agent** 的可观测性拆分为两个职责清晰的独立层面：进程内确定性追踪记录与基于 OpenTelemetry 的 OTLP HTTP 日志导出。`@game-agent/trace` 定义 `TraceRecord` 数据模型、纯过滤函数以及永不向调用方抛错的内存/JSONL 接收器，服务于网关、行为树（behavior tree）与测试。`@game-agent/otel` 提供 kernel（插件内核）服务（`ctx.otel`），按需创建相互隔离的常规事件通道与按字节限流的会话日志 OTLP 通道，不共享队列或采集端身份。

## 目录

- [包含的包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包含的包

`packages/telemetry/` 将本地运行时追踪接收器与挂载到 kernel 的 OpenTelemetry 传输工厂清晰分开：

| 包目录 | 类型 | 职责 |
|---|---|---|
| [`otel/`](otel/README.zh.md) | `package-reference` | 提供 `ctx.otel` 服务，创建隔离的常规事件（`EventLogReporter`）与按字节限流的会话日志（`SessionLogReporter`）OTLP HTTP 导出器 |
| [`trace/`](trace/README.zh.md) | `package-library` | 提供 `TraceRecord`、`TraceCategory`、`filterTrace` 及无抛错接收器（`MemoryTraceSink`、`JsonlTraceSink`、`FanOutTraceSink`、`nullTraceSink`） |

<a id="related-documentation"></a>
## 相关文档

- [遥测与追踪子系统](../../docs/subsystems/telemetry.zh.md) — 串联 `telemetry/` 与会话上报后端的跨包遥测架构。
- [系统架构](../../docs/architecture.zh.md#10-observability) — 网关、行为树步进与故障如何产出 `TraceRecord` 记录。
- [@game-agent/session-telemetry](../../packages/session/session-telemetry/README.zh.md) — 消费 `ctx.otel` 的会话事件采集与脱敏 seam。

<a id="dev-note"></a>
## 开发备注

无。
