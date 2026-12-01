---
description: 为运行时设置管理与凭据操作暴露 Typert RPC 端点。
kind: package-reference
---

# Settings Controller

[English](README.md) | 中文

## 概述

`@game-agent/api-settings-controller` 提供 `SettingsController`（`ctx.settingsController`）与 `CredentialsController`（`ctx.credentialsController`），使本地与远程客户端能够查看模式、安全修改设置、打开设置文档并管理已存储的凭据。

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

在已提供 `typert`、`settings` 与 `credentials` 服务的容器中注册该插件即可。

```ts
import * as settingsController from '@game-agent/api-settings-controller'

app.plugin(settingsController)
```

### 关键导出与服务

- `SettingsController`（`ctx.settingsController`，命名空间 `settings`）：暴露 `describe`、`update`、`replace`、`mutate` 与 `openSettingsDocument`。
- `CredentialsController`（`ctx.credentialsController`，命名空间 `credentials`）：暴露凭据检查与更新 RPC 方法。
- 类型（`./types`）：导出 `SettingsDocumentOpenValue` 及相关控制器契约。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>源码结构</summary>

设置模式与变更处理器位于 [src/index.ts](src/index.ts)，凭据处理器位于 [src/credentials.ts](src/credentials.ts)，共享值类型位于 [src/types.ts](src/types.ts)。

- [src/index.ts](src/index.ts)：`SettingsController` 服务注册与 `settings` 命名空间方法。
- [src/credentials.ts](src/credentials.ts)：`credentials` 命名空间下的 `CredentialsController` 服务。
- [src/types.ts](src/types.ts)：包含 `SettingsDocumentOpenValue` 的共享类型。

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [API 包组](../README.zh.md) — 控制器与网关包总览。
- [API 与 SDK 子系统](../../../docs/subsystems/api-and-sdk.zh.md) — Typert 控制器注册详情。

-----

<a id="model-experience"></a>
## 模型体验

#### 模型看到什么

设置与凭据位于语言模型提示词之外；模型仅能感知配置变更后带来的运行时行为变化。

#### KV Cache 影响

除非上游配置切换导致启用工具或提示词变化，否则本控制面代码包不会修改系统提示或工具模式。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 凭据存储安全性与校验能力依赖底层的 `credentials` 与 `settings` 内核/运行时提供者。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

有关 Typert 控制器注册详情，参见 [docs/subsystems/api-and-sdk.zh.md](../../../docs/subsystems/api-and-sdk.zh.md) 与 [packages/api/README.zh.md](../README.zh.md)。

</details>
