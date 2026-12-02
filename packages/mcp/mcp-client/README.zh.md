---
description: "MCP 客户端桥接插件：每个实例经 stdio 或 Streamable HTTP 连接一个 MCP 服务器，把其工具以 mcp__<server>__<tool> 注册到 ctx.tools，支持重连、凭据模板、OAuth 与按需加载工具。"
kind: "package-reference"
---

# `@game-agent/mcp-client`

[English](README.md) | 中文

## 概述

`@game-agent/mcp-client` 每个插件实例连接一个外部 MCP（Model Context Protocol）服务器，连接方式为子进程（stdio）或 Streamable HTTP，并把服务器的工具以 `mcp__<serverName>__<tool>` 注册到 `ctx.tools`。调用与原生工具一样经过共享的工具执行流水线。服务器的 instructions 以原文加入系统提示词；挂载了 `ctx.mcpResources` 时，其资源也经该服务提供。默认不连接任何服务器；断开的连接按退避重连，缓慢或故障的服务器可能拖慢启动或让调用失败。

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

在 `ctx.tools` 之后为每个服务器加一行 `@game-agent/mcp-client`；服务器提供资源时，同时挂载 [`@game-agent/mcp-resources`](../mcp-resources/README.zh.md)。

### 适用场景

要让 agent 使用某个非游戏 MCP 服务器（例如记忆或知识服务器）的工具时，选用 `@game-agent/mcp-client`。若要在运行时通过设置增删、重启服务器，请挂载 [`@game-agent/mcp-manager`](../mcp-manager/README.zh.md)，而不是写固定的行。游戏通过 `@game-agent/transport-mcp` 接入，而不是通过本包。

### 最小配置

```yaml
- id: memory
  name: '@game-agent/mcp-client'
  config:
    serverName: memory
    transport: stdio
    command: memory-server
    args: [serve]
```

| 字段 | 传输方式 | 默认值 | 说明 |
|---|---|---|---|
| `serverName` | 两者 | 必填 | 工具名中的命名空间；`[A-Za-z0-9_-]{1,32}`，同一作用域内唯一 |
| `transport` | 两者 | 必填 | `stdio` 或 `streamable-http` |
| `command`、`args`、`env`、`cwd` | `stdio` | `[]`、`{}`、`''` | 不经 shell 运行的程序及其参数；`env` 合并到经过清洗的父进程环境之上 |
| `url`、`headers`、`oauth` | `streamable-http` | `{}` | 端点、额外请求头与可选的 OAuth 身份 |
| `toolCallTimeoutMs` | 两者 | `60000` | 单次工具调用或资源请求的超时 |
| `startupTimeoutMs` | 两者 | 无 | 单次连接尝试加首次工具列举的时间预算 |
| `closeTimeoutMs` | 两者 | `5000` | 关闭传输的时间预算 |
| `failOnStartupError` | 两者 | `false` | 首次连接失败时让插件加载失败 |
| `expandTemplates` | 两者 | `false` | 解析传输字符串中的 `${credential:…}`，并在诊断信息中隐去其值 |
| `maxInstructionBytes` | 两者 | `32768` | 接受的服务器 instructions 最大字节数 |
| `reconnect` | 两者 | 启用，`500` 到 `30000` 毫秒，`10` 次 | 连接断开后的退避策略 |
| `toolLoading` | 两者 | `eager` | `on-demand` 把工具列在提示词中，由各 agent 按需加载 |
| `catalogDescriptionMaxLength` | 两者 | `160` | 按需加载目录中每个工具摘要的字符数 |

[`src/index.ts`](src/index.ts) 与 [`src/config.ts`](src/config.ts) 是权威定义。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明连接与工具注册；配置见[使用本包](#use-this-package)。

### 设计概念

`apply()` 在所在作用域预留 `serverName`，启动一代连接，并在首次工具列举完成后才结束激活。每个工具变成一个 `ToolDefinition`，其执行以原始工具名、调用的中止信号和超时调用 `client.callTool()`；定义通过 `ctx.tools.register` 注册，因此权限策略、审批与 post-execute 步骤和原生工具一样适用。不满足 64 字符 `[A-Za-z0-9_-]` 限制的名称会被规范化，并追加服务器与工具身份的哈希。服务器的工具列表变化时，整体注销旧一代、注册新一代。连接断开后按退避重连期间，其工具仍保持注册，调用以 `MCP_SERVER_UNAVAILABLE` 失败；连续失败 `maxAttempts` 次后注销工具并停止重连。`McpClientHost` 供管理类插件校验、挂载、探测与授权服务器。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口、`Config`、命名空间预留与启动 |
| [`src/connection.ts`](src/connection.ts) | 连接监管、重连策略与服务器 instructions |
| [`src/generation.ts`](src/generation.ts) | 单代连接及其取消 |
| [`src/deadline.ts`](src/deadline.ts) | 启动与关闭时限 |
| [`src/tools.ts`](src/tools.ts) | 工具发现、公开名称、工具定义与结果校验 |
| [`src/tool-loading.ts`](src/tool-loading.ts) | 按需加载的工具目录与逐 agent 加载 |
| [`src/server-context.ts`](src/server-context.ts) | 系统提示词中的服务器 instructions 与资源登记 |
| [`src/transport.ts`](src/transport.ts) | stdio 与 Streamable HTTP 传输 |
| [`src/credentials.ts`](src/credentials.ts)、[`src/templates.ts`](src/templates.ts) | `${credential:…}` 模板与隐去 |
| [`src/oauth.ts`](src/oauth.ts)、[`src/oauth-credentials.ts`](src/oauth-credentials.ts)、[`src/oauth-options.ts`](src/oauth-options.ts) | OAuth 授权与已保存的授权 |
| [`src/host.ts`](src/host.ts) | 供管理类插件使用的 `McpClientHost` |
| [`src/probe.ts`](src/probe.ts) | 列出工具名的一次性连接探测 |
| [`src/status.ts`](src/status.ts)、[`src/diagnostic.ts`](src/diagnostic.ts) | 连接状态单元与错误码 |
| [`src/types.ts`](src/types.ts) | 对外的状态与结果类型 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/mcp/`](../README.zh.md) — MCP 连接、资源与服务器管理的分组概览。
- [`@game-agent/mcp-resources`](../mcp-resources/README.zh.md) — 连接向其登记的共享资源工具。
- [`@game-agent/mcp-manager`](../mcp-manager/README.zh.md) — 由设置驱动的一组本类客户端。
- [`@game-agent/tools`](../../core/tools/README.zh.md) — 每次 MCP 工具调用都经过的执行流水线。
- [`@game-agent/transport-mcp`](../../transport/transport-mcp/README.zh.md) — 以传输适配器方式通过 MCP 接入游戏。

-----

<a id="model-experience"></a>
## 模型体验

### MCP 工具与服务器 instructions

#### 模型看到什么

每个服务器工具显示为 `mcp__<serverName>__<tool>`，带服务器给出的说明和输入 schema；使用 `toolLoading: on-demand` 时，则是一份工具摘要的提示词目录，agent 从中加载工具。服务器发来的 instructions 以原文出现在系统提示词的 `### MCP server: <serverName>` 之下。

#### Token 影响

连接期间每次请求为每个服务器工具多一个 schema，按需加载时则是较短的目录；服务器 instructions 最多增加 `maxInstructionBytes`。

#### KV Cache 影响

服务器连接、断开或改变工具列表时，工具 schema 与 instructions 都会变化，每次变化都会改变请求前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下为对照 [`src/index.ts`](src/index.ts)、[`src/connection.ts`](src/connection.ts) 与 [`src/server-context.ts`](src/server-context.ts) 核实的当前行为：

- 服务器 instructions 原样进入系统提示词，没有不可信数据标注；只连接其 instructions 可以当作 agent 指引接受的服务器。
- 不支持 MCP 提示词模板与资源订阅。
- 一个插件实例只连接一个服务器；多个服务器需要多行配置或使用管理器。
- 连续 `maxAttempts` 次重连失败后，工具保持注销，直到重新加载插件或重启宿主。
- 端到端测试 [`tests/mcp-client.e2e.ts`](tests/mcp-client.e2e.ts) 还会对接 `@modelcontextprotocol/server-everything` 与 `server-filesystem` 两个参考服务器，它们不是工作区依赖；安装方法与 `GAME_AGENT_MCP_REFERENCE_BIN` 的设置见该文件开头的注释，未安装时这两组用例跳过。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
