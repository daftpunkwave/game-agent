---
description: "在 gameAgentHome 下的 .anonymous-user-id 中生成并持久化稳定的随机 AnonymousUserId UUID。"
kind: "package-library"
---

# @game-agent/anonymous-user-id

[English](README.md) | 中文

## 概述

`@game-agent/anonymous-user-id` 负责生成、落盘并返回品牌化类型 `AnonymousUserId`，用作本地 **game-agent** 安装实例的唯一标识。调用方通过 `getOrCreateAnonymousUserId` 读取 `$GAME_AGENT_HOME/.anonymous-user-id`（或指定的 `gameAgentHome` 目录），并在首次使用时自动创建，全过程纯本地完成、不采集任何个人凭证。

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

当遥测、启动诊断或 CLI 工具需要跨重启保持稳定、且不绑定操作系统用户名或账号密钥的本地安装 ID 时，使用 `@game-agent/anonymous-user-id`。本包仅导出普通 Node.js 函数与类型，不注册 kernel（插件内核）插件。

### 入口点

从 [`src/index.ts`](src/index.ts) 导入 `getOrCreateAnonymousUserId` 与 `AnonymousUserId`：

```ts
import { getOrCreateAnonymousUserId } from '@game-agent/anonymous-user-id'

const installId = await getOrCreateAnonymousUserId()
const customId = await getOrCreateAnonymousUserId({ gameAgentHome: '/custom/home' })
```

成功时返回从 `ANONYMOUS_USER_ID_FILE_NAME`（`.anonymous-user-id`）读取或新生成的品牌化 UUID 字符串；磁盘读写错误由 `node:fs` 向上抛出。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`getOrCreateAnonymousUserId` 通过 `@game-agent/home-paths` 解析 `gameAgentHome` 路径；若 `.anonymous-user-id` 已存在且非空则直接读取并去除首尾空白，否则确保目录存在后使用 `node:crypto` 的 `randomUUID()` 生成新 UUID 并由 `@game-agent/brand` 赋予品牌类型，并发首次写入遇到 `EEXIST` 时会回读既有文件。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 导出 `AnonymousUserId`、`ANONYMOUS_USER_ID_FILE_NAME`、`AnonymousUserIdOptions` 与 `getOrCreateAnonymousUserId` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`identity/`](../README.zh.md) — 包分组概览。
- [`@game-agent/home-paths`](../../util/home-paths/README.zh.md) — 解析默认 `$GAME_AGENT_HOME` 目录路径。
- [`@game-agent/telemetry-otel`](../../telemetry/otel/README.zh.md) — 附带安装标识属性的 OpenTelemetry 上报传输层。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/anonymous-user-id` 仅读写本地 `.anonymous-user-id` 文件，不向模型暴露任何提示词、消息或工具。

#### KV Cache 影响

本包不参与系统提示词前缀或对话上下文构造，对 KV Cache 没有任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

当前限制主要源于本地文件持久化模式：

- 删除 `$GAME_AGENT_HOME/.anonymous-user-id` 后，下次调用会重新生成新的随机 UUID。
- 依赖 `node:fs` 文件系统读写，不适用于纯浏览器环境。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
