---
description: "叠加于 @game-agent/base 之上的 SDK profile bundle：在命令行启动插件之后挂载 stdio JSON-RPC 服务端，供 @game-agent/sdk-client 驱动 game-agent --profile sdk。"
kind: "package-bundle"
---

# @game-agent/sdk-app

[English](README.md) | 中文

## 概述

`@game-agent/sdk-app` 把 `@game-agent/base` 变成一个由外部程序通过 stdio JSON-RPC 驱动的运行时。`@game-agent/app-boot` 内置的 `sdk` profile 模板依次组合 `@game-agent/base` 与本 bundle，`@game-agent/sdk-client` 以 `game-agent --profile sdk` 的形式把它作为子进程启动。其启动插件解析命令行，只在解析成功后发布就绪信号，并在标准输入关闭时结束进程。stdout 专属于协议，因此本 profile 不得加入任何写 stdout 的日志插件。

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

### 在 profile 中启用本 bundle

在 `gameAgent.profile.bundles` 中将 `"@game-agent/sdk-app"` 置于 `"@game-agent/base"` 之后，或直接启动内置 `sdk` profile。程序通常不必手动启动它：`@game-agent/sdk-client` 的 `GameAgent` 会启动它并负责协议交互。

```json
{
  "name": "game-agent-profile-sdk",
  "private": true,
  "dependencies": {},
  "gameAgent": {
    "profile": {
      "bundles": ["@game-agent/base", "@game-agent/sdk-app"]
    }
  }
}
```

```sh
pnpm game-agent --profile sdk --help
```

### 包含的变更与能力

[`game-agent.patch.yml`](game-agent.patch.yml) 在 `@game-agent/base` 之上叠加以下各行：

| 补丁目标 / 插件 | 职责 | 详情 |
|---|---|---|
| `system-prompt`（覆写） | 设置编码人格设定 | 将 `personaPrefix` 设为 `"You are a coding agent powered by the {{model}} model."` |
| `sdk-app-startup`（`@game-agent/sdk-app`） | 解析命令行 | 注入 `cmdlineArgs`；只接受 `--help`；解析成功后把标准输入 EOF 绑定到启动器退出，并提供 `ctx.sdkAppStartup` |
| `sdk-jsonrpc-server` | 提供 SDK 协议服务 | 注入 `sdkAppStartup` 与 `loader`，因此 `--help` 不会占用传输通道；`maxTokensAsSuccess` 读取 `GAME_AGENT_MAX_TOKENS_AS_SUCCESS`（默认 `true`） |
| `hmr`（禁用） | 保持进程稳定 | 由客户端持有的子进程不做模块热重载 |
| `action-cards` | 卡片类型的技能注册表 | 挂载共享服务；本仓库没有随附卡片类型，因此不列出任何技能 |
| `connection`、`file-upload` | 宿主端服务 | 挂载连接与上传服务，但不启动 Web 服务 |
| `workspace`、`schedule`、`tool-schedule` | 工作区与提醒 | `schedule` 注入 `sdkSessionActivation`，使到期项能送达 SDK 会话 |
| `time-context`、`tool-ask-user`、`file-reference-local` | 模型上下文与工具 | 当前时间上下文、向用户提问工具与本地 `@file` 引用 |
| `present`、`deliverable-file-references` | 交付物 | `present` 工具把选定的文件记为 `deliverables/presented` 事件，提示词指引告诉模型如何链接文件以及何时调用它 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

[`src/index.ts`](src/index.ts) 构建一个以所配置 profile 命名（`config.profile`，默认 `sdk`）的无选项 Commander 程序，并交给 `parseCmdline` 解析。其 action 先调用 `exitOnStdinEnd`，再提供 `SDK_APP_STARTUP_SERVICE`（`sdkAppStartup`）。由于 JSON-RPC 服务端行注入了该服务，Loader 只在解析成功后激活服务端，`--help` 退出时不会占用 stdio。`@game-agent/sdk-minimal` 以 `profile: sdk-minimal` 复用同一个启动插件。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`game-agent.patch.yml`](game-agent.patch.yml) | 叠加于 `@game-agent/base` 之上的 profile 补丁 |
| [`package.json`](package.json) | 声明 `gameAgent.bundle.patch`，导出 `.` 与 `./game-agent.patch.yml` |
| [`src/index.ts`](src/index.ts) | `sdk-app-startup` 插件（`Config`、`SDK_APP_STARTUP_SERVICE`、`apply`） |
| [`locale/`](locale/) | 各语言的 profile 标题与描述 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`packages/bundle/`](../README.zh.md) — profile 组合包分组概览。
- [`@game-agent/base`](../base/README.zh.md) — 本 bundle 依赖的核心 bundle。
- [`@game-agent/sdk-minimal`](../sdk-minimal/README.zh.md) — 复用本启动插件的独立最小 SDK 树。
- [`@game-agent/sdk-jsonrpc-server`](../../sdk/server/README.zh.md) — 本 bundle 挂载的协议服务端。
- [`@game-agent/sdk-client`](../../sdk/client/README.zh.md) — 启动本 profile 的客户端。

-----

<a id="model-experience"></a>
## 模型体验

间接影响：通过 `@game-agent/base` 中的插件与本 bundle 对 `system-prompt` 的覆写（`personaPrefix: "You are a coding agent powered by the {{model}} model."`），以及本 bundle 加入的向用户提问工具、提醒工具和当前时间上下文。

#### KV Cache 影响

本 bundle 在各轮之间保持固定的单行 `personaPrefix`；前缀缓存与压缩行为由 `@game-agent/system-prompt`、`@game-agent/agent-loop` 与 `@game-agent/compaction-basic` 负责。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前约束反映本仓库目前随附的各行。

- **依赖 `@game-agent/base`**：启动插件需要 `cmdlineArgs` 与启动器退出接口，服务端需要 base 中的 agent 与会话各行。
- **没有卡片类型**：`action-cards` 已挂载，但本仓库没有随附卡片类型，因此不列出任何技能。
- **stdout 被占用**：任何写 stdout 的插件都会破坏 JSON-RPC 流。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
