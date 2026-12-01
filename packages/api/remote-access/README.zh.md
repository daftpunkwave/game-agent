---
description: "宿主方法级远程访问控制服务（ctx.remoteAccess），裁决非所有者 Peer 的 RPC 调用、事件订阅与权限快照。"
kind: "package-reference"
---

# @game-agent/api-remote-access

[English](README.md) | 中文

## 概述

`@game-agent/api-remote-access` 提供 `RemoteAccessService`（`ctx.remoteAccess`），负责在 `@game-agent/api-remote-gateway` 与各领域控制器上执行面向非所有者呼叫方的方法级鉴权与按 `Peer` 访问快照生成。网关在分派调用或转发事件前统一询问 `decide()`，列表接口经 `allows()` 过滤条目，同时通过 `REMOTE_ACCESS_SNAPSHOT_KEY`（`snapshot.ts`）向前端首屏注入初始访问基线。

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

只要宿主向浏览器、协同运维人员或受限共享连接暴露远程控制器，并需要基于角色、动作与条件策略（`RemoteAccessPolicy`）精细管控访问边界，就挂载 `@game-agent/api-remote-access`（`@game-agent/api-remote-gateway` 强制依赖）。

### 最小配置

`@game-agent/api-remote-access` 默认导出 `RemoteAccessService` 并附带 `RemoteAccessBaseline`、`REMOTE_ACCESS_SNAPSHOT_KEY` 及 `./typert` / `./remote` 权限快照远程方法，无需配置字段（`config: {}`）：

```ts
import RemoteAccessService from '@game-agent/api-remote-access'

ctx.plugin(RemoteAccessService)
```

`decide`、`allows`、`snapshotFor`、`touch` 与 `invalidate` 见 [`src/index.ts`](src/index.ts)，纯类型策略模型见 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

将策略绑定（`RemoteAccessBinding`、`RemoteAccessRole`、`RemoteAccessCondition`）集中在 `ctx.remoteAccess` 服务内，使业务控制器无需自行重复维护角色矩阵。规则发生变更时通过 `touch()` / `changed()` / `invalidate()` 刷新各 `Peer` 的权限快照并通知客户端重同步界面可见性。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `RemoteAccessService`（`ctx.remoteAccess`）、`RemoteAccessBaseline` 与 `decide`/`allows` 裁决 |
| [`src/snapshot.ts`](src/snapshot.ts) | 首页全局快照键常量 `REMOTE_ACCESS_SNAPSHOT_KEY` |
| [`src/types.ts`](src/types.ts) | 客户端安全的策略、授权裁决、拒绝详情与流帧类型（`./types`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`api/`](../README.zh.md) — 远程网关与领域控制器包组概览。
- [`@game-agent/api-remote-gateway`](../remote-gateway/README.zh.md) — 在派发调用和转发事件前调用 `decide()` 的网关调度器。
- [`@game-agent/client-connection`](../../client/connection/README.zh.md) — 构造并认证入站 `Peer` 身份的传输插件。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/api-remote-access` 仅校验宿主远程接口的方法调用权限，不生成系统提示词或工具。

#### KV Cache 影响

本包只作用于 RPC 与前端 UI 授权层，对模型上下文及 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

权限裁决仅覆盖接入网关与控制器的远程调用路径：

- 控制器列表过滤及非网关 HTTP 路由仍需各自显式配合 `allows()` 或 `@game-agent/host-webserver` 授权钩子。
- 非所有者越权调用返回脱敏后的 `RemoteAccessDeniedDetails`，不会向外部泄漏内部资源细节。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
