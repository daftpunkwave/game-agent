---
description: "独立的最小 SDK profile bundle：一棵完整的 Kernel 树，包含 stdio JSON-RPC、以 MODEL_API_KEY 鉴权的 Messages API 路由、持久 shell 工具、图片读取与 JSONL 会话。"
kind: "package-bundle"
---

# @game-agent/sdk-minimal

[English](README.md) | 中文

## 概述

`@game-agent/sdk-minimal` 是一个自成一体的 SDK profile，不叠加在 `@game-agent/base` 之上：其补丁插入整棵 Kernel 树。内置的 `sdk-minimal` profile 通过 stdio JSON-RPC 为 `@game-agent/sdk-client` 提供服务，只带一条 Messages API 路由、一个持久 bash 或 PowerShell 工具、仅限图片的文件读取与 JSONL 会话。当嵌入方程序需要一套小而可预期的工具时选用它。它执行 shell 命令时不经过沙箱。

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

将 `"@game-agent/sdk-minimal"` 作为唯一的 bundle，或在 `@game-agent/sdk-client` 的 `GameAgent` 中传入 `profile: 'sdk-minimal'`。模型密钥取自 `MODEL_API_KEY`，端点取自 `MODEL_BASE_URL`。

```json
{
  "name": "game-agent-profile-sdk-minimal",
  "private": true,
  "dependencies": {},
  "gameAgent": {
    "profile": {
      "bundles": ["@game-agent/sdk-minimal"]
    }
  }
}
```

```sh
MODEL_API_KEY=... MODEL_BASE_URL=https://models.example pnpm game-agent --profile sdk-minimal --help
```

### 包含的变更与能力

[`game-agent.patch.yml`](game-agent.patch.yml) 插入一棵完整的树：

| 行 | 职责 | 详情 |
|---|---|---|
| `sdk-app-startup`、`sdk-jsonrpc-server` | SDK 协议 | 以 `profile: sdk-minimal` 复用 `@game-agent/sdk-app` 的启动插件；`maxTokensAsSuccess: false` |
| `llm`、`llm-api-extensions`、`messages-auth`、`llm-messages` | 模型路由 | 一条 Messages API 路由（`apiKeyEnv: MODEL_API_KEY`）；上下文窗口取自 `GAME_AGENT_CONTEXT_WINDOW`（默认 `1000000`） |
| `system-prompt` | 提示词 | `personaPrefix` 取自 `GAME_AGENT_SYSTEM_PROMPT`；关闭运行时身份与运行时上下文两节 |
| `persistent-bash` / `persistent-pwsh`、`pty`、`terminal-bash` / `terminal-pwsh` | Shell | 每个平台一个持久 shell（非 Windows 用 bash，Windows 用 PowerShell），命令超时 300 秒 |
| `tool-fs` | 文件 | 只开启 `readImage`；文本读取、写入与编辑均关闭 |
| `sandbox-policy` | 沙箱 | `mode: danger-full-access`，工作区根目录为 `process.cwd()` |
| `sessions` | 持久化 | JSONL 存于 `$GAME_AGENT_HOME/sessions`，不压缩 |
| `session`、`agent`、`agent-loop`、`tools`、`compaction-basic`、`image-offload`、`token-meter` 等核心行 | Agent 内核 | 每个服务行都显式列出；不含任何可选生产者 |
| `mcp-resources` | MCP 资源 | 共享资源工具，只在有 MCP 服务器登记后出现；不挂载任何服务器 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

本包没有自己的插件。[`src/index.ts`](src/index.ts) 是一个空模块入口；bundle 的实质就是补丁。由于补丁是一次 `insert` 全部行，用户 profile、home 与调用级补丁仍叠加在其上，但不含 `@game-agent/base` 的任何内容。启动行引用 `@game-agent/sdk-app`，因此 `--help` 不会占用传输通道，标准输入 EOF 结束进程的方式与 `sdk` profile 完全相同。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`game-agent.patch.yml`](game-agent.patch.yml) | 本 profile 的完整 Kernel 树 |
| [`package.json`](package.json) | 声明 `gameAgent.bundle.patch`，并依赖各行引用的全部包 |
| [`src/index.ts`](src/index.ts) | 空模块入口 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`packages/bundle/`](../README.zh.md) — profile 组合包分组概览。
- [`@game-agent/sdk-app`](../sdk-app/README.zh.md) — 叠加于 `@game-agent/base` 的 `sdk` profile，也是本 bundle 复用的启动插件。
- [`@game-agent/sdk-client`](../../sdk/client/README.zh.md) — 启动本 profile 的客户端。
- [`@game-agent/messages-auth`](../../llm/messages-auth/README.zh.md) — `MODEL_API_KEY` 与 `MODEL_BASE_URL` 如何作用于路由。

-----

<a id="model-experience"></a>
## 模型体验

间接影响：通过本 bundle 插入的各行。系统提示词只含 `personaPrefix`（默认 `"You are a helpful software engineer assistant."`），模型只看到一个持久 shell 工具与一个图片读取工具。

#### KV Cache 影响

关闭运行时身份与运行时上下文两节后，系统提示词就是固定的 `personaPrefix` 加工具定义；缓存与压缩行为由 `@game-agent/system-prompt`、`@game-agent/agent-loop` 与 `@game-agent/compaction-basic` 负责。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前约束来自最小树本身以及本仓库目前随附的各行。

- **不做沙箱**：`sandbox-policy` 为 `danger-full-access`，shell 命令以进程的全部权限运行。
- **没有文本文件工具**：`tool-fs` 只开放图片读取；模型通过 shell 读写文本。
- **凭据只来自环境变量**：密钥取自 `MODEL_API_KEY`；没有凭据库或交互式登录。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
