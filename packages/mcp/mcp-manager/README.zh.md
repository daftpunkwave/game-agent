---
description: "MCP 服务器管理器（ctx.mcpManager）：由设置驱动的一组 mcp-client 实例，支持实时调和、状态、重启、探测、OAuth 授权，以及 watch、restart、probe 远程方法。"
kind: "package-reference"
---

# `@game-agent/mcp-manager`

[English](README.md) | 中文

## 概述

`@game-agent/mcp-manager` 注册 `ctx.mcpManager`，让一组 [`@game-agent/mcp-client`](../mcp-client/README.zh.md) 实例与两个来源保持一致：易变的 `servers` 设置，以及其他插件在自身生命周期内登记的条目。新增、停用、删除或修改一个条目，会在不重启宿主的情况下挂载、卸载或重建对应服务器。它报告每个服务器的状态，并把 `watch`、`restart` 与 `probe` 作为远程方法提供给管理界面。由人在设置中管理 MCP 服务器、而不是写固定配置行时，选用本包。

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

在 `ctx.tools` 之后挂载管理器；条目使用 `${credential:…}` 模板或 OAuth 时，同时挂载 `ctx.credentials`。

### 适用场景

宿主有设置界面、运维人员在其中新增或编辑 MCP 服务器时，选用 `@game-agent/mcp-manager`。服务器固定时，直接写 `@game-agent/mcp-client` 行更简单。本仓库的共享组成都不挂载管理器。

### 最小配置

```yaml
- id: mcp-manager
  name: '@game-agent/mcp-manager'
  inject: [credentials]
  config:
    servers:
      memory:
        transport: stdio
        command: memory-server
        args: [serve]
```

`servers` 中以 `serverName` 为键的每个条目接收 `transport`、stdio 字段（`command`、`args`、`env`、`cwd`）或 HTTP 字段（`url`、`headers`、`oauth`）、`enabled`（默认 `true`）、`startupTimeoutMs`（默认 `30000`）、`toolLoading`（默认 `eager`），以及传给客户端的可选 `toolCallTimeoutMs`、`closeTimeoutMs` 与 `reconnect`。[`src/index.ts`](src/index.ts) 定义了 `McpManagedServerEntry`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明调和过程；配置见[使用本包](#use-this-package)。

### 设计概念

管理器校验自己负责的条目字段，并创建一个 `McpClientHost`，由它校验客户端字段并挂载、探测与授权服务器。`servers` 设置或已登记条目的每次变化，都在一个队列中调和实际实例：新的已启用条目被挂载，被删除或停用的条目被卸载，快照发生变化的条目被重建。所有实例都挂在管理器的 fiber 之下，因此释放管理器会释放每个实例及其工具。`probe()` 单独连接一个已配置的服务器来列出其工具，不影响正在运行的实例；`startAuthorization()`、`cancelAuthorization()` 与 `signOut()` 按条目管理 OAuth 授权。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `McpServerManager`（`ctx.mcpManager`）、条目 schema、调和与远程方法 |
| [`src/types.ts`](src/types.ts) | 供管理界面使用的服务器视图与状态类型 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/mcp/`](../README.zh.md) — MCP 连接、资源与服务器管理的分组概览。
- [`@game-agent/mcp-client`](../mcp-client/README.zh.md) — 每个受管条目最终成为的客户端。
- [`@game-agent/settings`](../../settings/settings/README.zh.md) — 编辑易变 `servers` 字段的设置接口。
- [`@game-agent/credentials`](../../credentials/credentials/README.zh.md) — 模板与 OAuth 授权所用的凭据引用。

-----

<a id="model-experience"></a>
## 模型体验

间接影响：通过它挂载的 [`@game-agent/mcp-client`](../mcp-client/README.zh.md) 实例；管理器本身不增加提示词文本或工具。

#### KV Cache 影响

挂载、卸载或重建受管服务器会改变已注册的 MCP 工具与服务器 instructions，从而改变请求前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下为对照 [`src/index.ts`](src/index.ts) 核实的当前行为：

- 某个条目清理失败后，在宿主重启前无法替换该条目。
- 插件登记的条目与配置的条目不能使用同一个 `serverName`。
- 管理服务器需要一个调用这些远程方法的客户端；本仓库没有提供这样的界面。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
