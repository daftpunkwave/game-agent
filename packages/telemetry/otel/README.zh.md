---
description: "注册 ctx.otel 服务、为常规分析事件与按字节限流的会话日志提供隔离 OTLP HTTP 导出通道的 kernel 服务包。"
kind: "package-reference"
---

# @game-agent/otel

[English](README.md) | 中文

## 概述

`@game-agent/otel` 注册 `ctx.otel`（`OTel`）kernel（插件内核）服务，用于构建彼此隔离的 OpenTelemetry OTLP HTTP 日志导出通道，挂载本身不创建后台队列或网络连接。消费方通过 `ctx.otel.createEventReporter` 创建按条数批处理且支持中止取消的常规事件通道，或通过 `ctx.otel.createSessionLogReporter` 创建串行发送、请求体上限为 `SESSION_LOG_MAX_REQUEST_BYTES`（`4_000_000` 字节）的会话日志通道。每个通道的脱敏、队列限额与 `shutdown` 释放均由各自调用方负责。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

当能力插件（如 `@game-agent/session-telemetry-otel`）需要通过 `ctx.otel` 获取独立可控的 OTLP 日志上报器时，应挂载 `@game-agent/otel`。

### 何时选用

当不同遥测流必须严格隔离队列、请求头、TLS Agent 与采集端 URL 时，选用 `@game-agent/otel`。在禁止网络 I/O 的认知包或无采集端环境中不要挂载；进程内本地结构化追踪请改用 `@game-agent/trace`。

### 最小配置

在 `game-agent.patch.yml` 中无参挂载，或通过 `ctx.plugin(...)` 加载即可：

```yaml
- id: otel
  name: '@game-agent/otel'
```

`OTel` 服务本身无插件级 `Config` 配置；调用方在执行 `ctx.otel.createEventReporter(options)` 或 `ctx.otel.createSessionLogReporter(options)` 时传入类型化选项，详见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明两条独立 OTLP 通道如何保证队列隔离、字节上限与取消语义；服务挂载方式见[使用本包](#use-this-package)。

### 设计思路

挂载 `OTel`（`super(ctx, 'otel')`）仅在 `ctx.otel` 上暴露无状态工厂。`EventLogReporter` 将 OpenTelemetry `BatchLogRecordProcessor` 与基于 `got` 的 `createEventLogExporter` 组合：禁止重定向（`followRedirect: false`）、限制响应体不超过 4 MiB、对 `429`/`502`/`503`/`504` 最多重试 5 次（`backoffLimit: 5000`）、在关闭时销毁专用 HTTP(S) Agent，并在 `shutdown(signal)` 取消时立即终止在途请求与退避等待。`SessionLogReporter` 则在 `createLogExporter` 之上使用自定义 `SessionLogProcessor`：通过 `JsonLogsSerializer` 对每条记录仅测量一次序列化字节大小，拒绝超过 `maxRequestBytes`（`1..4_000_000`）的单条记录而不截断，按单请求并发串行发送队列批次（默认 `maxQueueSize: 2048`、`maxExportBatchSize: 512`、`scheduledDelayMillis: 1000`、`exportTimeoutMillis: 30000`），超时后通过 `onFailure` 告警并提供 `stopPending()` 丢弃超时后的排队记录。两条通道均不支持 `selfObsMeterProvider`，也不继承环境变量 `OTEL_EXPORTER_OTLP_HEADERS`。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `OTel` 服务类、`ctx.otel` 类型扩展与公开类型重导出 |
| [`src/event-log.ts`](src/event-log.ts) | `EventLogReporter`、`OTelEventRecord`、`EventLogOptions` 与支持取消信号的 `shutdown(signal)` |
| [`src/event-transport.ts`](src/event-transport.ts) | 面向常规事件的 `got` 可取消 OTLP HTTP 导出器（`createEventLogExporter`） |
| [`src/session-log.ts`](src/session-log.ts) | `SessionLogReporter`、`SESSION_LOG_MAX_REQUEST_BYTES`、`resolveSessionLogLimits` 与字节限流处理器 |
| [`src/transport.ts`](src/transport.ts) | 共用 `LogExporterOptions`、`createLogExporter` 与显式请求头/Agent 解析（`logTransportOptions`） |
| [`locale/en.json`](locale/en.json) | 英文插件元信息标题（`otel`） |
| [`locale/zh.json`](locale/zh.json) | 中文插件元信息标题 |
| [`tests/event-log.spec.ts`](tests/event-log.spec.ts) | 验证常规通道中止取消、禁止重定向、Agent 销毁与响应体限制的测试 |
| [`tests/session-log.spec.ts`](tests/session-log.spec.ts) | 验证会话通道字节上限、序列化异常隔离、看门狗告警与通道隔离的测试 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [telemetry/ 包分组](../README.zh.md) — 追踪与 OpenTelemetry 包家族总览。
- [遥测与追踪子系统](../../../docs/subsystems/telemetry.zh.md) — 与会话遥测采集及脱敏策略的协同架构。
- [@game-agent/session-telemetry-otel](../../session/session-telemetry-otel/README.zh.md) — 使用 `SessionLogReporter` 上报经反馈授权会话日志的消费方插件。
- [@game-agent/trace](../trace/README.zh.md) — 无网络依赖的进程内结构化追踪接收器。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `@game-agent/otel` 仅在 `ctx.otel` 上提供出站 OTLP 日志导出通道工厂，不注册模型工具、提示词或对话消息。

#### KV Cache 影响

本包从不接触模型请求、工具定义或对话状态，对 KV Cache 没有任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

基于当前源码与测试验证的限制如下：

- `SessionLogProcessor` 强制执行 `SESSION_LOG_MAX_REQUEST_BYTES`（未压缩 UTF-8 上限 `4_000_000` 字节），任何单条序列化结果超出 `maxRequestBytes` 的记录都会被直接拒绝，不会截断或拆分负载。
- `SessionLogReporter.shutdown()` 不接受用于中止未结算 HTTP 请求的 `AbortSignal`；调用方须在外层关闭超时后调用 `stopPending()` 丢弃排队记录，同时等待在途网络槽位结算。
- `LogExporterOptions` 与 `SessionLogProcessorOptions` 刻意排除 `selfObsMeterProvider`，因此导出器自观测指标不会产生记录。
- 挂载 `OTel` 时不会校验采集端 URL 或资源属性，参数错误仅在调用方实例化具体上报器时抛出。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
