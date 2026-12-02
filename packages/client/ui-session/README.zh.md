---
description: "面向 Session Controller 列表、交互状态与逐会话上下文的 React 与 Slot 适配器。"
kind: "package-reference"
---
# @game-agent/client-ui-session

[English](README.md) | 中文

## 概述

使用本包可通过标准 Slot 钩子公开 Session catalog 与 retain 信息。它按 `SessionBinding` 物化钩子和 prop，而 `SessionProvider` 可以继承外围 binding 或绑定显式 `SessionReference`。它拥有进程本地的 pending-interaction 策略，但不拥有 Controller transport、历史或 reference。

领域插件通过 `ctx.uiSession.registerPendingInteraction(precedence)` 发布等待用户处理的请求，`ctx.uiSession.pendingInteractions` 以只读方式提供每个 Session 优先级最高的请求。会话状态表与 `useSessionStatus` 归 [`@game-agent/client-ui-session-status`](../ui-session-status/README.zh.md) 所有。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [访问 Hook](#access-hooks)
- [子服务](#sub-services)
- [模型体验](#model-experience)
- [已知限制与暂缓事项](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

### 何时使用

任何通过 `ctx.uiSession` 或会话钩子读取当前会话的插件之前，都要先挂载它。

### 入口

浏览器半边是 `src/client/index.ts`（`./client`），声明 `inject = ['sessions', 'slots', 'remoteAccess']`，由 `@game-agent/web-app` 套件的 `ui-session` 行挂载。客户端构建把它打成 `lib/client.js`，由客户端模块加载器在页面里求值。包根 `src/index.ts` 是配置按名加载的宿主半边。

```yaml
- id: ui-session
  name: '@game-agent/client-ui-session'
```

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现地图——点击展开</summary>

| 文件 | 作用 |
|---|---|
| [`src/client/index.ts`](src/client/index.ts) | 插件入口：`uiSession` 服务、会话选择与访问钩子 |
| [`src/client/session-provider.tsx`](src/client/session-provider.tsx) | 把组件限定到单个会话的 React 提供者 |

</details>

<a id="access-hooks"></a>
## 访问 Hook

本包注入 Client `remoteAccess` 服务，并在其 `source()` 之上发布会话访问 Hook：根作用域的 `useSessionAccess(sessionId, action)` 回答某一个 Session 资源上的访问，Session 作用域的 `useAccess(action)` 回答所绑定 Session 资源上的访问；`global` 资源上的答案是另一个 Hook `useRemoteAccess(action)`，两者互不遮蔽。`ctx.uiSession.whenAccess(sessionId, action, callback)` 是 `useSessionAccess` 在 JS 侧的对应：当前 Peer 能在该 Session 上调用 `action` 期间保持回调的效果，语义同 `ctx.remoteAccess.whenAccess`。SessionMaybe 作用域的 `useAccess(action)` 在未绑定 Session 时返回 `undefined`，调用方将其视为不允许；需要 `global` 资源上的判断时读 `useRemoteAccess`。快照语义归 [`@game-agent/api-remote-access`](../../api/remote-access/README.zh.md)。

<a id="sub-services"></a>
## 子服务

`ctx.uiSession` 的类型是 `UiSessionService`。以 Kernel 服务 `uiSession.x` 提供子服务 `x`、并以 `ctx.uiSession.x` 读取的包，把成员 `x` 声明合并进该接口；[`@game-agent/client-ui-session-status`](../ui-session-status/README.zh.md) 就以这种方式提供 `ctx.uiSession.sessionStatus`。

<a id="model-experience"></a>
## 模型体验

无，因为本包适配浏览器侧 Session 状态，不注册任何面向模型的内容。

#### KV Cache 影响

无；Session selector 与 Slot scope 不会组装模型请求。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- **Pending interaction 是进程本地投影**——浏览器重连后，所属 Remote waterfall（瀑布式事件）必须重放仍未完成的请求。


<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

无。

</details>
