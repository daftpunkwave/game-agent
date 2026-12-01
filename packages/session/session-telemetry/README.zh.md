---
description: "会话遥测采集 seam（ctx.sessionTelemetry），负责在移交上报后端前采集事件副本并运行 fail-closed 脱敏瀑布流。"
kind: "package-library"
---

# @game-agent/session-telemetry

[English](README.md) | 中文

## 概述

`@game-agent/session-telemetry` 承担会话事件上报的采集与脱敏侧契约（`ctx.sessionTelemetry`、`SessionTelemetryBackend`）。其核心 `SessionTelemetryCoordinator` 同时订阅规范会话事件流与 `agent/error` 总线，为每条逻辑事件构建深拷贝 `SessionTelemetryRecord`，同步派发 fail-closed 的 `session-telemetry/record` 脱敏瀑布流，并将清理后的记录移交 [`@game-agent/session-telemetry-otel`](../session-telemetry-otel/README.zh.md) 等后端。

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

### 适用场景

当编写遥测字段脱敏插件（监听 `session-telemetry/record` 瀑布流）或实现上报后端（如 `@game-agent/session-telemetry-otel`）时使用本包。该包在本仓库文档规范中被归类为 `package-library`，导出协调器类与 `Context` 类型扩展供后端服务继承或组合。

### 入口点

从 [`src/index.ts`](src/index.ts) 实例化 `SessionTelemetryCoordinator` 或挂载 `session-telemetry/record` 脱敏拦截器：

```ts
import { SessionTelemetryCoordinator, type SessionTelemetryRecord } from '@game-agent/session-telemetry'

ctx.on('session-telemetry/record', (record, next) => next())
```

脱敏监听器同步返回新记录且严禁就地修改入参；任何监听器抛出异常都会触发 fail-closed 收敛——仅丢弃当条待导出记录，既不影响 agent 主循环也不改动原始持久化会话日志。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

将采集/脱敏侧（`session-telemetry`）同网络传输侧（`session-telemetry-otel` 与 `@game-agent/otel`）彻底拆分，保证落盘规范日志永远保持原始完整，同时部署方可在 `session-telemetry/record` 上按需叠加脱敏规则。未挂载规则时深拷贝记录按原样透传；若某规则抛错，隔离容器只抑制该条导出记录，不泄漏未脱敏数据。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 声明 `SessionTelemetryBackend`（`ctx.sessionTelemetry`）、严重级别与 `session-telemetry/record` 事件 |
| [`src/coordinator.ts`](src/coordinator.ts) | 实现 `SessionTelemetryCoordinator`，统一实时订阅与按需读取采集路径 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话持久化、投影与遥测包组概览。
- [`@game-agent/session-telemetry-otel`](../session-telemetry-otel/README.zh.md) — 接收脱敏后日志的 OTLP HTTP 上报后端。
- [遥测与追踪子系统](../../../docs/subsystems/telemetry.zh.md) — 追踪记录与 OTLP 遥测整体架构。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/session-telemetry` 仅在旁路采集、脱敏与转发会话日志，不向模型注入提示词或工具。

#### KV Cache 影响

本包只对会话事件做只读深拷贝与旁路脱敏处理，对模型提示词与 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

遥测脱敏与导出坚持严格 fail-closed 边界：

- 本包自身不内置任何默认 `session-telemetry/record` 脱敏规则；若未挂载外部规则，采集到的事件深拷贝会直接流向上报后端。
- `session-telemetry/record` 监听器抛错时采取 fail-closed 机制直接拦截丢失当条导出记录，不会回退发送原始未处理副本。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
