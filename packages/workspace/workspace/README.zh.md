---
description: "工作区实体注册表（ctx.workspaceRegistry），管理基于规范路径的持久化工作区、经过会话头校验的会话归属、排序、置顶与归档。"
kind: "package-reference"
---

# `@game-agent/workspace`

[English](README.md) | 中文

## 概述

`@game-agent/workspace` 基于 `@game-agent/storage-domain` 与 `@game-agent/session-persistence` 注册 `ctx.workspaceRegistry`（`WorkspaceRegistry`），按规范化目录路径（`fs.realpath`）组织会话工作区（workspace）。启动时它会恢复未完成的变更标记，按规范 `cwd` 一次性引导历史会话，并提供串行化方法用于创建、列举、重排、删除与解析工作区，挂载/卸载/重排会话，以及全局置顶或归档会话。创建要求目标必须是已存在的完全限定目录，删除工作区仅移除注册表记录而保留磁盘目录与会话日志。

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

在挂载 `@game-agent/storage-domain` 与 `@game-agent/session-persistence` 后加载 `WorkspaceRegistry`；浏览器或 RPC 客户端若仅需 `Workspace`、`WorkspaceId`、`SessionActivity` 或 Typert 资源声明，可只导入 `@game-agent/workspace/types`。

<a id="when-to-choose-it"></a>
### 何时选用

当需要跨进程重启持久化保存界面/API 工作区分组、人工排序及会话归档/置顶状态时选用本包。若关注单轮会话的工作目录路径围栏与工具路径解析，请改用 [`@game-agent/working-directory`](../../session/working-directory/README.zh.md)。

<a id="minimal-configuration"></a>
### 最小配置

在 `game-agent.patch.yml` 中挂载（或调用 `ctx.plugin(WorkspaceRegistry)`）；[`src/index.ts`](src/index.ts) 声明 `static inject = ['storageDomain', 'sessionPersistence']` 且无 `Config` 字段：

```yaml
- id: workspace
  name: '@game-agent/workspace'
```

核心注册表与事件接口：

- `ctx.workspaceRegistry`：`create(path, title?)`、`initializeDefault(resolveDirectory)`、`get(id)`、`list()`、`delete(id)`、`insertBefore(id, beforeId?)`、`resolveByPath(path)`、`archiveSession(sessionId, options?)`、`unarchiveSession(sessionId)`、`pinSession(sessionId)`、`unpinSession(sessionId)`、`archivedSessionIds`、`pinnedSessionIds`。
- `Workspace` 实体：`setTitle(title)`、`attachSession(sessionId)`、`insertSessionBefore(sessionId, beforeSessionId?)`、`detachSession(sessionId)`、`getSessionHeaders()`、`status()`（`'ok' | 'missing-dir'`）。
- kernel（插件内核）事件：`'workspace/session-activity'`（`waterfall`）、`'workspace/session-stop'`（`parallel`）、`'workspace/session-archived'`（`parallel`）与 `'workspace/session-unarchiving'`（`parallel`）。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何实现上述行为；可观测的外部约定见[使用本包](#use-this-package)。

<a id="design-concept"></a>
### 设计思路

在 `src/spec.ts` 中，`workspaceDomainSpec` 声明 `workspace` 域（`version: 2`），包含 `workspaces` `KvTable` 与保存 `initialized`、`defaultWorkspaceId`、`workspaceIds`、`archivedSessionIds`、`pinnedSessionIds` 和 `pendingMutation` 的 `WorkspaceDomainState` 单例。在 `src/index.ts` 中，`WorkspaceRegistry` 通过 `operationTail` 串行化写入，在读写前先恢复中断的 `create`/`delete` `pendingMutation` 标记，使用 `src/paths.ts` 中的 `realpathNormalize` 规范化路径（在调用 `realpath` 前先拒绝相对路径），并维护内存中的 `WorkspaceEntity` 缓存与规范 `cwd` 会话头索引。在 `src/entity.ts` 中，`WorkspaceEntity.mutate` 通过 `table.update` 更新记录，清理失效候选会话（同时保留 `ENOENT` 的完全限定目录），盖上 `updatedAt` 时间戳，并在持久化成功后才替换本地快照（snapshot）。

<a id="source-map"></a>
### 源码导览

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `WorkspaceRegistry` 服务（`ctx.workspaceRegistry`）、历史引导、归档/置顶 API 与 `workspace/session-*` 事件 |
| [`src/entity.ts`](src/entity.ts) | 包内私有的 `WorkspaceEntity` 实现与 `WorkspaceMoveInvalidError` |
| [`src/paths.ts`](src/paths.ts) | `fullyQualifiedWorkspacePath`、`defaultWorkspaceTitle` 与 `realpathNormalize` |
| [`src/spec.ts`](src/spec.ts) | Zod schema（`workspaceRecord`、`workspaceDomainState`）与 `workspaceDomainSpec`（`version: 2`） |
| [`src/types.ts`](src/types.ts) | 无 kernel 依赖的 `./types` 入口（`Workspace`、`WorkspaceId`、`SessionActivityKindMap`、Typert 资源/错误映射） |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/storage-domain`](../../storage/storage-domain/README.zh.md) — 持久化 `workspaceDomainSpec` 所用的 `ctx.storageDomain` KV 域引擎。
- [`@game-agent/session-persistence`](../../session/session-persistence/README.zh.md) — 在启动与挂载会话时提供持久化会话头索引。
- [`@game-agent/agent`](../../core/agent/README.zh.md) — 在 `workspace/session-activity` 上安装 `turn` 族监听器。
- [`@game-agent/api-workspace-controller`](../../api/workspace-controller/README.zh.md) — 通过 Typert RPC 暴露工作区增删改查、排序、置顶与归档接口。

-----

<a id="model-experience"></a>
## 模型体验

无直接或间接影响：`WorkspaceRegistry` 在模型提示词、工具与 `session.surface` 之外管理工作区持久化分组、显示顺序、置顶与归档状态。

#### KV Cache 影响

工作区、置顶与归档写入均不修改 `session.surface`、系统提示词或请求头，对 KV Cache 状态无影响（仅当 `archiveSession(..., { stopActivity: true })` 取消进行中轮次时产生间接生命周期中断）。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts)、[`src/entity.ts`](src/entity.ts) 与 [`src/paths.ts`](src/paths.ts) 源码核验的当前边界：

- `WorkspaceRegistry` 启动时强制依赖 `storageDomain` 与 `sessionPersistence`，且 `initializeDefault` 要求可选服务 `ctx.sessions` 已挂载否则抛错。
- `create` 与 `resolveByPath` 会拒绝相对路径、不存在的目录（`ENOENT`）或非目录路径，因为 `realpathNormalize` 强制校验已存在的完全限定目录。
- 删除工作区仅移除注册表记录与排序条目，磁盘上的工作区目录与持久化会话日志均保持不变。
- 带 `{ stopActivity: true }` 调用 `archiveSession` 时，会在不等待运行中轮次、后台任务或定时调度完全停稳的情况下派发 `workspace/session-stop`，且监听方报错仅记录日志而不回滚归档状态。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
