---
description: 管理智能体会话生命周期、提示词排队、工作区打开以及远程会话事件。
kind: package-reference
---

# Session Controller

[English](README.md) | 中文

## 概述

`@game-agent/api-session-controller` 在 `session` Typert 命名空间下挂载 `SessionController`（`ctx.sessionController`）、`SessionFileReferences` 与 `SessionSkillCatalog`，并向已连接客户端流式推送生命周期事件（`added`、`removed`、`status`、`activity`、`error`）。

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

将 `SessionController` 与会话运行时、智能体注册表、附件/上传服务及 Typert 网关一同挂载，即可对外暴露会话 RPC 命令与事件流。

```ts
import * as sessionController from '@game-agent/api-session-controller'

app.plugin(sessionController, {
  nativeOpen: false,
  listWorkSliceMs: 16,
})
```

### 关键导出与服务

- `SessionController`（`ctx.sessionController`）：提供 `resolveAgent`、`list`、`search`、`create`、`selectModel`、`modelCatalog`、`canOpenWorkspacePath`、`workspaceDesktop`、`openWorkspacePath`、`workspacePathApplications`、`rename`、`fork`、`prompt`、`attachment` 与 `updateQueue`。
- `SessionFileReferences`（`ctx.sessionFileReferences`）：通过 Typert 将会话上下文桥接到 `fileReferences` 查询。
- `SessionSkillCatalog`（`ctx.sessionSkillCatalog`）：基于当前智能体与工作目录暴露会话可用技能。
- `Config`：`{ nativeOpen?: boolean; listWorkSliceMs?: number }`（默认值：`listWorkSliceMs = 16`）。
- 事件（`./remote-events`）：`'api-session/added'`、`'api-session/removed'`、`'api-session/status'`、`'api-session/activity'` 与 `'api-session/error'`。

回答转发审批或提问的客户端也需注册 `agent` Client Context 适配器。共用的 `identity`、`resolve`、所有权与组合规则见 [Remote 网关参考](../remote-gateway/README.zh.md#client-agent-context-adapter)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>源码结构</summary>

会话状态投影、延续处理、排队提示词更新与助手流规范化分别位于 [src/](src/) 下的职责模块中，并由 [src/control.ts](src/control.ts) 与 [src/index.ts](src/index.ts) 协同编排。

恢复对话时沿用该会话记录的 Agent 预设。在预设功能启用前创建的会话恢复时沿用部署共享的工具组合。

- [src/index.ts](src/index.ts)：插件导出、依赖声明与服务注册。
- [src/control.ts](src/control.ts)：核心 `SessionController` RPC 处理器与远程事件发射。
- [src/file-references.ts](src/file-references.ts)：用于工作区文件查询的 `SessionFileReferences` 服务。
- [src/skill-catalog.ts](src/skill-catalog.ts)：用于列举会话技能的 `SessionSkillCatalog` 服务。
- [src/remote-events.ts](src/remote-events.ts)：远程事件定义与载荷辅助函数。
- [src/types.ts](src/types.ts)：共享控制器请求、响应与事件契约。

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [API 包组](../README.zh.md) — 控制器与网关包总览。
- [API 与 SDK 子系统](../../../docs/subsystems/api-and-sdk.zh.md) — 控制器约定以及 `./typert` / `./remote` 产物生成。

-----

<a id="model-experience"></a>
## 模型体验

#### 模型看到什么

模型不会直接调用 `SessionController`；提示词提交、附件与队列更新会通过会话运行时和智能体循环作为结构化轮次传入。

#### KV Cache 影响

本控制器运行在推理循环之上，在不注入额外系统提示文本的前提下保留现有的提示前缀缓存行为。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 需要宿主容器中已挂载 `agentDefaultModel`、`agents`、`attachments`、`fileUploads`、`fs`、`llm`、`remoteAccess`、`sessions`、`sessionProjections`、`sessionQuery`、`typert`、`typertGateway` 与 `workspaceRegistry` 服务。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

有关控制器约定以及生成的 `./typert` 与 `./remote` 产物，参见 [docs/subsystems/api-and-sdk.zh.md](../../../docs/subsystems/api-and-sdk.zh.md) 与 [packages/api/README.zh.md](../README.zh.md)。

</details>
