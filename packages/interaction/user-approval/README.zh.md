---
description: "默认关闭放行的权限审批 seam（ctx.approval），通过作用域隔离的 approval/request 瀑布流与会话策略实现审批控制。"
kind: "package-reference"
---

# @game-agent/user-approval

[English](README.md) | 中文

## 概述

`@game-agent/user-approval` 提供 `ApprovalService`（`ctx.approval`）服务，作为工具执行高风险或受控动作前的审批闸门。该包支持部署级默认策略（`Config.policy`：`ask` 或 `never`）、基于 `ctx.sessionProjections` 的会话级覆盖（`setApprovalPolicy` / `setPolicy`），按 `@game-agent/scope` 作用域过滤的 `approval/request` 瀑布流分发（无监听方认领时默认安全拒绝），以及可选的等待时限（`Config.timeoutMs`）：到点仍无人应答的请求会被撤回并拒绝。每个审批请求都带有稳定的 `requestId`，它与持久化审计记录对应，并在 Remote 重投时保持不变。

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

当 Shell、文件系统或外部副作用工具在执行前需要人工授权确认时，挂载 `@game-agent/user-approval`。在自动化 CI 或无人值守环境中可配置 `policy: never` 自动拒绝审批弹窗防止阻塞，交互式终端或 Web 界面则使用 `policy: ask` 接入 `approval/request`。应答方可能长时间缺席时（例如客户端来来去去的长期宿主），再加上 `timeoutMs`，避免无人应答的请求让 agent 停住。

### 最小配置

`@game-agent/user-approval` 导出 `ApprovalService`（`inject = ['sessionProjections']`），在 [`src/index.ts`](src/index.ts) 中定义默认 `policy: 'ask'`：

```yaml
- id: approval
  name: '@game-agent/user-approval'
  config:
    policy: ask
    timeoutMs: 300000
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `policy` | `'ask'` | 部署默认 `ApprovalPolicy`：`'ask'` 触发 `approval/request`；`'never'` 直接自动拒绝需审批动作 |
| `timeoutMs` | 无 | `'ask'` 请求的等待毫秒数；到点时中止应答方的 signal，请求以 `'unavailable'` 结束，即被拒绝、绝不放行。省略表示不限时 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`ApprovalService` 向 `ctx.sessionProjections` 注册持久化的 `approvalStateDefinition`，确保每个会话的 `approval/policy` 切换在会话重启回放时保持一致。当调用 `request()` 处理 `ask` 级别请求时，服务通过 `@game-agent/scope` 按归属 agent 路由 `approval/request` 瀑布流事件；单次授权仅对该请求有效，无人应答则自动 fail-closed 拒绝。`./types` 保持纯类型以供浏览器安全消费。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `ApprovalService`（`ctx.approval`）、`Config`（`policy`、`timeoutMs`）、`setPolicy`、`request` 及其时限、投影注册 |
| [`src/types.ts`](src/types.ts) | `ApprovalRequestId`、`ApprovalOutcome` 与作用域事件 `approval/request`（`./types`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`interaction/`](../README.zh.md) — 交互与权限控制包组概览。
- [`@game-agent/permission-presets`](../permission-presets/README.zh.md) — 联合编排审批策略与沙箱模式的权限预设服务。
- [`@game-agent/scope`](../../core/scope/README.zh.md) — 按 agent 作用域隔离 `approval/request` 事件分发。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响；调用 `ctx.approval.request(...)` 的上层工具会根据拒绝或批准结果返回相应工具响应给模型，本包自身不增加任何系统提示词或工具。

#### KV Cache 影响

本包不直接改写系统前缀或消息结构，在工具结果返回前对 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

权限控制严格遵循默认拒绝与持久化投影要求：

- 当处于 `ask` 模式且没有任何监听方响应 `approval/request` 时，请求会直接 fail-closed 拒绝而不会放行执行。
- 转发到远程网关的请求会一直等到有客户端回答；不配 `timeoutMs` 时，它会等到本轮被取消为止。到点的结果记为 `unavailable`，与没有应答方时相同。
- 依赖 `ctx.sessionProjections` 持久化和恢复每会话 `approval/policy` 覆盖状态。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
