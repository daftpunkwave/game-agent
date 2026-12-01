---
description: "不可变的分层启动环境快照，记录 process、project-env 与 user-env 来源层级并提供 SSH 启动检测。"
kind: "package-library"
---

# @game-agent/launch-environment

[English](README.md) | 中文

## 概述

`@game-agent/launch-environment` 在启动阶段捕获不可变的 `LaunchEnvironmentSnapshot`，使运行时消费方读取一致的启动变量并知晓每个值的信任来源层（`process`、`project-env` 或 `user-env`）。`createLaunchEnvironmentSnapshot` 按规范信任顺序冻结各层副本，`launchEnvironmentOf(ctx)` 则读取 `ctx.launchEnvironment` 并在缺失时回退至 `process.env`。`launchedThroughSsh` 仅检查 `process` 层中的 `SSH_CONNECTION` 或 `SSH_TTY`，防止 `.env` 文件伪造 SSH 会话。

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

当消费方需要在工作目录切换（`chdir`）或工作区变更后仍读取一致的启动变量，或需要通过 `getFrom` 将查询范围限定在特定可信层级时（由 `@game-agent/app-boot`、`@game-agent/credentials`、`@game-agent/credentials-local`、`@game-agent/llm-messages`、`@game-agent/messages-auth` 与 `@game-agent/cli` 消费），选用 `@game-agent/launch-environment` 而非直接读取 `process.env`。本包为纯工具库，不提供 kernel（插件内核）插件接口。

### 入口点

启动器通过 `createLaunchEnvironmentSnapshot(layers)` 构建快照，消费方则通过 `launchEnvironmentOf(ctx)` 从 `Context` 获取当前快照。完整导出接口与 `Context` 模块扩充定义见 [`src/index.ts`](src/index.ts)。

```ts
import { createLaunchEnvironmentSnapshot, launchedThroughSsh } from '@game-agent/launch-environment'

const snapshot = createLaunchEnvironmentSnapshot([
  { source: 'user-env', path: '/home/user/.game-agent/.env', values: { API_KEY: 'user' } },
  { source: 'process', values: { SSH_TTY: '/dev/pts/0' } },
])
const key = snapshot.get('API_KEY') // { value: 'user', source: 'user-env', path: ... }
const isSsh = launchedThroughSsh(snapshot) // true
```

`get(name)` 依次检索 `process`、`project-env` 与 `user-env`，均未命中时返回 `undefined`；空字符串值会原样保留，由各消费方自行判定含义。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明层级顺序、大小写折叠与 `Context` 回退机制；公共约定见[使用本包](#use-this-package)。

### 设计概念

`createLaunchEnvironmentSnapshot` 将传入的每一层拷贝至内部 `Map`，并通过 `lookupKey` 规范化变量名（在 `win32` 上转为大写，其余平台保持精确大小写），防止 Windows 大小写差异分裂优先级。无论输入层级顺序如何，`SOURCE_ORDER` 始终固定为 `['process', 'project-env', 'user-env']`，而 `getFrom(name, sources)` 仅在调用方允许的层级中检索。本包为 `@game-agent/kernel` 的 `Context` 接口扩充 `launchEnvironment?: LaunchEnvironmentSnapshot`（槽位键 `GAME_AGENT_LAUNCH_ENVIRONMENT_KEY = 'launchEnvironment'`）；当宿主未挂载该槽位时，`launchEnvironmentOf(ctx)` 返回仅包含当前 `process.env` 的 `'process'` 单层快照。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `createLaunchEnvironmentSnapshot`、`launchEnvironmentOf`、`launchedThroughSsh`、`GAME_AGENT_LAUNCH_ENVIRONMENT_KEY` 与 `Context` 扩充 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/http-proxy`](../http-proxy/README.zh.md) — 基于 `LaunchEnvironmentSnapshot` 解析出站代理策略的消费方。
- [`@game-agent/kernel`](../../kernel/README.zh.md) — 被 `launchEnvironment` 扩充的 `Context` 容器。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/launch-environment` 仅保存启动期环境变量快照，不涉及任何面向模型的提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/launch-environment` 不产生任何提示词内容或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于不可变快照语义及与 `.env` 文件解析的刻意分离：

- **不包含 `.env` 文件解析**：调用方须自行读取并解析 `.env` 文件后，再以 `LaunchEnvironmentLayerInput[]` 传给 `createLaunchEnvironmentSnapshot`。
- **不跟踪启动后的 `process.env` 修改**：快照一经创建即冻结，不会反映后续对 `process.env` 的改动（仅当未挂载快照时 `launchEnvironmentOf(ctx)` 会读取当前 `process.env`）。
- **空字符串视为已设置值**：某层提供 `""` 时会命中 `get()`/`getFrom()` 并遮蔽低优先级层级，空值语义交由各消费方自行裁决。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
