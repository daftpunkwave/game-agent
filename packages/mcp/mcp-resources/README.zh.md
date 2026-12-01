---
description: "按作用域划分的 MCP 资源注册表（ctx.mcpResources），以及三个共享模型工具，用于列出已配置 MCP 服务器的资源、列出资源模板与读取资源。"
kind: "package-reference"
---

# `@game-agent/mcp-resources`

[English](README.md) | 中文

## 概述

`@game-agent/mcp-resources` 注册 `ctx.mcpResources`，每个 MCP 连接以其服务器名在此登记资源访问。只要某个作用域中至少登记了一个服务器，模型就会获得三个共享工具 `list_mcp_resources`、`list_mcp_resource_templates` 与 `read_mcp_resource`，以及一行列出可用服务器名的提示词。二进制资源内容只做描述，不发送给模型。凡是挂载 MCP 连接的地方都挂载本包；没有服务器时，它不增加工具，也不增加提示词文本。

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

在 `ctx.tools` 之后挂载本服务；在同一作用域或父作用域中挂载的 [`@game-agent/mcp-client`](../mcp-client/README.zh.md) 连接会向它登记。

### 适用场景

只要可能连接提供资源的 MCP 服务器，就选用 `@game-agent/mcp-resources`。在有服务器登记之前它没有任何开销，因此共享的 base 组成在不带任何服务器的情况下也挂载了它。

### 最小配置

```yaml
- id: mcp-resources
  name: '@game-agent/mcp-resources'
```

本服务没有配置项。连接调用 `ctx.mcpResources.register(server, provider)`，其中提供方为 `resources/list`、`resources/templates/list` 与 `resources/read` 实现 `request()`；[`src/index.ts`](src/index.ts) 定义了这些接口。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明作用域划分与工具的生命周期；约定见[使用本包](#use-this-package)。

### 设计概念

登记按作用域保存，查找时把调用方作用域与其父作用域合并，因此 agent 能看到为它自己和为宿主登记的服务器。某个作用域中的第一次登记会在该作用域注册三个工具，最后一次登记移除时一并移除工具。工具调用在发起任何网络操作之前，先在调用方作用域中解析指定的服务器，该服务器不可见时以参数错误失败。存在 `ctx.systemPrompt` 时，`mcp-resource-servers` 段落按码元顺序列出可见的服务器名。结果渲染为 JSON，每个 base64 `blob` 替换为一条大小说明。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `McpResourceRuntime`（`ctx.mcpResources`）、按作用域登记与提示词段落 |
| [`src/tools.ts`](src/tools.ts) | 三个资源工具及其 schema |
| [`src/render.ts`](src/render.ts) | 让二进制负载不进入模型历史的结果渲染 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/mcp/`](../README.zh.md) — MCP 连接、资源与服务器管理的分组概览。
- [`@game-agent/mcp-client`](../mcp-client/README.zh.md) — 登记资源提供方的连接插件。
- [`@game-agent/scope`](../../core/scope/README.zh.md) — 用于隔离各 agent 的按作用域登记机制。

-----

<a id="model-experience"></a>
## 模型体验

### `list_mcp_resources`、`list_mcp_resource_templates`、`read_mcp_resource` 与 `mcp-resource-servers`

#### 模型看到什么

有服务器可见时：一行 `## MCP resource servers` 提示词，列出可作为 `server` 参数的服务器名；三个工具都接收 `server`，两个列表工具另有可选的 `cursor`，`read_mcp_resource` 另有 `uri`。结果是协议 JSON，其中的二进制内容被替换为 `[binary resource: N base64 characters; available to programmatic callers]`。

#### Token 影响

至少有一个服务器可见时，多三个小型工具 schema 和一行简短提示词；资源内容本身可能很大。

#### KV Cache 影响

第一个服务器登记时工具与提示词行出现，最后一个移除时消失，服务器增减也会改变列出的名称，这些事件都会改变请求前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下为对照 [`src/index.ts`](src/index.ts) 与 [`src/render.ts`](src/render.ts) 核实的当前行为：

- 只支持 `resources/list`、`resources/templates/list` 与 `resources/read`；不支持资源订阅和 MCP 提示词模板。
- 二进制资源内容从不送达模型，只提供给程序化调用方。
- 同一作用域中两个同名服务器会被拒绝。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
