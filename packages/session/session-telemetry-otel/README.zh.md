---
description: "经反馈授权通过 ctx.otel 发送受字节上限约束的 OpenTelemetry HTTP 会话日志后端（OpenTelemetrySessionBackend）。"
kind: "package-reference"
---

# @game-agent/session-telemetry-otel

[English](README.md) | 中文

## 概述

`@game-agent/session-telemetry-otel` 实现 [`@game-agent/session-telemetry`](../session-telemetry/README.zh.md) 并对接 [`ctx.otel`](../../telemetry/otel/README.zh.md)（`inject = ['sessions', 'otel']`）。在默认的 `FEEDBACK_ONLY` 模式下，仅当用户显式提交反馈授权后，才通过 OpenTelemetry HTTP 上传受字节约束且经过脱敏的会话日志批次；设为 `DISABLED` 时停止导出并在收到反馈时记录告警日志。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

### 何时选择

当部署需要将用户明确反馈授权的会话轨迹通过 OpenTelemetry HTTP（`GAME_AGENT_TELEMETRY_OTLP_URL`）收集用于问题诊断时，启用 `@game-agent/session-telemetry-otel`。完全离线或严格隐私模式可设 `mode: DISABLED` 或省略该行。

### 最小配置

`@game-agent/session-telemetry-otel` 在 [`src/index.ts`](src/index.ts) 中导出 `OpenTelemetrySessionBackend`、`SessionTelemetryMode` 与 `Config`：

```yaml
- id: session-telemetry-otel
  name: '@game-agent/session-telemetry-otel'
  config:
    mode: FEEDBACK_ONLY
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `mode` | `'FEEDBACK_ONLY'` | `'FEEDBACK_ONLY'` 仅上报经用户反馈授权的会话日志；`'DISABLED'` 关闭全部 OTLP 上报 |
| `otlp` / 导出配置 | 可选（上传时 `url` 必填） | 显式 HTTP 传输及路由请求头设置（不自动继承环境默认凭据） |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`OpenTelemetrySessionBackend` 将采集与 `session-telemetry/record` 脱敏交由 `@game-agent/session-telemetry`，从 `ctx.otel` 获取独立的按字节限流 `SessionLogReporter`，并严格按反馈事件门控外发（`FEEDBACK_ONLY`）。导出传输要求显式端点与头部配置，不静默继承环境凭据；若配置 `DISABLED`，遇到反馈事件仅打印 `DISABLED_FEEDBACK_WARNING`，并在停机时于 `DEFAULT_SHUTDOWN_TIMEOUT_MILLIS` 内排空。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `OpenTelemetrySessionBackend`、`SessionTelemetryMode`、`Config` 与 OTLP 上报调度 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 持久化、投影与遥测包组概览。
- [`@game-agent/session-telemetry`](../session-telemetry/README.zh.md) — 会话事件采集与 `session-telemetry/record` 脱敏接口。
- [`@game-agent/otel`](../../telemetry/otel/README.zh.md) — 构造字节有界 `SessionLogReporter` 通道的共享服务。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/session-telemetry-otel` 仅在旁路通过 OTLP HTTP 上报授权日志，不涉及任何提示词或模型工具。

#### KV Cache 影响

本包从不改写对话消息或系统前缀，对 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

隐私授权与网络发送遵循严格显式配置约束：

- 开启 `FEEDBACK_ONLY` 实际上传时须显式提供 HTTP `url`，不会隐式继承进程环境变量中的认证信息。
- 不支持导出器自监控计量；运行时必须组合 `@game-agent/session` 与 `@game-agent/otel`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
