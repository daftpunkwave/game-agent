# 遥测与追踪子系统

[English](telemetry.md) | 中文

**game-agent** 将运行时的结构化事件追踪（`packages/telemetry/`）与 kernel（插件内核）及会话层的 OpenTelemetry 导出（`packages/session/session-telemetry*`）清晰拆分为两条职责独立的通道。

## 运行时追踪（`@game-agent/trace`）

[`@game-agent/trace`](../../packages/telemetry/trace/README.zh.md) 将每一次网关处理、行为树 tick、决策、结算、运维操作与故障记录为 `TraceRecord`（`{ at, agentId, category, name, tags, detail }`），涵盖七种类别（`tick`、`intent`、`settlement`、`ingress`、`decision`、`operator`、`fault`）：

| 组件 | 行为 |
|---|---|
| `MemoryTraceSink` | 容量有界的内存缓冲，超限时优先淘汰最旧记录 |
| `JsonlTraceSink` | 仅追加的 JSON Lines 文件写入器，支持显式 `flush()` 与错误收敛 |
| `FanOutTraceSink` / `nullTraceSink` | 向多个接收器扇出广播，或静默丢弃记录 |
| `filterTrace` | 纯函数过滤器，按 `agentId`、`categories`、`tags`、`since` 与 `until` 筛选而不修改原记录 |

任何 trace 接收器均不得向 agent 主循环热路径抛错。

## kernel OpenTelemetry 通道

| 包名 | 服务 | 职责 |
|---|---|---|
| [`@game-agent/otel`](../../packages/telemetry/otel/README.zh.md) | `ctx.otel`（`OTel`） | 分别创建隔离的 `EventLogReporter`（按条数批处理的常规事件）与按字节限流的 `SessionLogReporter`；调用方负责排空并释放自身通道 |
| [`@game-agent/session-telemetry`](../../packages/session/session-telemetry/README.zh.md) | `ctx.sessionTelemetry` | 在上报 seam 侧负责会话事件的采集、投影与脱敏，再交由后端发送 |
| [`@game-agent/session-telemetry-otel`](../../packages/session/session-telemetry-otel/README.zh.md) | `OpenTelemetrySessionBackend` | 通过 OpenTelemetry HTTP 发送经反馈授权且受字节上限约束的会话日志批次 |
