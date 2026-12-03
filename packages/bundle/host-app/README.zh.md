---
description: "叠加于 @game-agent/base 之上的常驻宿主 bundle：以启动令牌认证绑定回环 HTTP 与 WebSocket 监听，打印并保存接入地址，经远程网关提供会话服务，不带浏览器前端。"
kind: "package-bundle"
---

# @game-agent/host-app

[English](README.md) | 中文

## 概述

`@game-agent/host-app` 把 `@game-agent/base` 变成一个远程客户端通过 HTTP 与 WebSocket 接入的常驻宿主。内置的 `host` profile 依次组合 `@game-agent/base` 与本 bundle；`game-agent --profile host` 默认绑定 `127.0.0.1:3080`，打印一个带启动令牌的接入地址，并保存到 `$GAME_AGENT_HOME/attach/host.url`。客户端用令牌换取 cookie，再调用会话、工作区与后台任务控制器。它不提供浏览器页面，也不提供远程 shell。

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

在 `gameAgent.profile.bundles` 中将 `"@game-agent/host-app"` 置于 `"@game-agent/base"` 之后，或直接启动内置 `host` profile：

```json
{
  "name": "game-agent-profile-host",
  "private": true,
  "dependencies": {},
  "gameAgent": {
    "profile": {
      "bundles": ["@game-agent/base", "@game-agent/host-app"]
    }
  }
}
```

```sh
pnpm game-agent --profile host
pnpm game-agent --profile host --port 0
pnpm game-agent --profile host --tls-cert ./server-chain.pem --tls-key ./server-key.pem
```

宿主会打印一行形如 `game-agent host: http://127.0.0.1:3080/?token=…` 的地址，随后打印 `game-agent host: access URL saved to …/attach/host.url`。客户端以 `GET /connect?token=…&interactions=answer`（或 `none`）兑换令牌，保留第一个 `Set-Cookie` 键值对，并在 `/api/<namespace>/<method>` 请求与 `/api/remote.mux` WebSocket 上携带它。

### 包含的变更与能力

[`game-agent.patch.yml`](game-agent.patch.yml) 在 `@game-agent/base` 之上叠加以下各行：

| 补丁目标 / 插件 | 职责 | 详情 |
|---|---|---|
| `system-prompt`（覆写） | 设置编码人格设定 | 将 `personaPrefix` 设为 `"You are a coding agent powered by the {{model}} model."` |
| `approval`（覆写） | 审批等待有时限 | 保留 base 的 `policy`；`timeoutMs` 取自 `GAME_AGENT_APPROVAL_TIMEOUT_MS`，默认 `300000`。到点的审批被拒绝，绝不放行 |
| `user-questions`（覆写） | 提问等待有时限 | `timeoutMs` 取自 `GAME_AGENT_QUESTION_TIMEOUT_MS`，默认 `120000`；`onTimeout` 取自 `GAME_AGENT_QUESTION_ON_TIMEOUT`，默认 `recommended` |
| `host-startup`（`@game-agent/host-app/startup`） | 解析命令行 | 注入 `cmdlineArgs`；解析 `--host`、`--port`、`--public-url`、可重复的 `--trusted-host`、`--tls-cert`、`--tls-key` 与 `--help`；拒绝通配地址、非数字端口、不成对的 TLS 文件与格式错误的公开地址；提供 `ctx.hostStartup` |
| `webserver` | 监听 | 注入 `hostStartup`；`host` 默认 `127.0.0.1`，`port` 默认 `3080`；gzip 压缩 |
| `connection`、`authentication-token`、`file-upload` | API 传输与接入 | 信任边界使用调用参数中的 `trustedHosts`；启动令牌与 `/connect` 兑换；流式上传 |
| `remotes` | 事件转发 | 把宿主事件（包括审批与向用户提问）转发给可回答的客户端 |
| `session-controller`、`workspace`、`workspace-controller`、`job-controller`、`workspace-files` | 远程 API | 会话命令与流、工作区、后台任务记录与工作区文件读取 |
| `schedule`、`tool-schedule`、`time-context` | 提醒与上下文 | 到期提醒送达目标会话；当前时间上下文 |
| `host-runtime`（`@game-agent/host-app`） | 接入地址 | 注入 `hostStartup`；加载树稳定后打印入口地址，并把第一个写入接入文件 |

`host-runtime` 还接受 `Config` 字段 `printUrl`（默认 `true`）、`accessFileHome`（缺省时不写文件）、`accessFileName`（默认 `host`）与 `publicUrl`。

审批与提问会转发给客户端，转发出去的请求要等客户端回答，所以不设时限时，只要没人连着，agent 就会停住。把任一时限变量设为 `0` 表示无限等待；其他不是正整数的值会让该行在启动时配置校验失败。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

[`src/startup.ts`](src/startup.ts) 用 `hostCommand` 构建命令，用 `resolveHostOptions` 校验，并提供 `HOST_STARTUP_SERVICE`（`hostStartup`）。监听、信任边界与运行时各行都注入该服务，因此 `--help` 与被拒绝的参数都不会绑定端口。叠加在本 bundle 之上的浏览器 bundle 复用 `hostCommand` 与 `resolveHostOptions`，再加入自己的参数。[`src/index.ts`](src/index.ts) 等待 `ctx.get('loader')?.await()` 与 `auditStartupEntries` 完成，随后为公开根地址（`publicUrl`，否则为监听源）发出 `webserver/entry-url`，并打印 `host-authentication-token` 等提供方加入的入口。它用 `writeFileAtomic`（`mode: 0o600`，目录 `0o700`）写入第一个入口，并在 effect 清理时删除该文件。非回环地址上的明文 HTTP 绑定会在 stderr 打印警告。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`game-agent.patch.yml`](game-agent.patch.yml) | 叠加于 `@game-agent/base` 之上的 profile 补丁 |
| [`package.json`](package.json) | 声明 `gameAgent.bundle.patch`；导出 `.`、`./startup` 与 `./public-url` |
| [`src/index.ts`](src/index.ts) | `host-runtime` 插件（`Config`、`accessFilePath`、`apply`） |
| [`src/startup.ts`](src/startup.ts) | `host-startup` 插件、`hostCommand`、`resolveHostOptions` |
| [`src/public-url.ts`](src/public-url.ts) | 公开根地址解析 `parsePublicUrl` |
| [`src/runtime-internals.ts`](src/runtime-internals.ts) | 内部 `stdout` 与 `stderr` 测试替换接口 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`packages/bundle/`](../README.zh.md) — profile 组合包分组概览。
- [`@game-agent/base`](../base/README.zh.md) — 本 bundle 依赖的核心 bundle。
- [`@game-agent/host-authentication-token`](../../host/authentication-token/README.zh.md) — 启动令牌及其 `/connect` 兑换。
- [`@game-agent/api-session-controller`](../../api/session-controller/README.zh.md) — 客户端调用的会话方法。
- [`@game-agent/client-connection`](../../client/connection/README.zh.md) — Node 或浏览器客户端使用的客户端传输。

-----

<a id="model-experience"></a>
## 模型体验

间接影响：通过 `@game-agent/base` 中的插件与本 bundle 对 `system-prompt` 的覆写（`personaPrefix: "You are a coding agent powered by the {{model}} model."`），以及本 bundle 加入的提醒工具与当前时间上下文。

#### KV Cache 影响

本 bundle 在各轮之间保持固定的单行 `personaPrefix`；前缀缓存与压缩行为由 `@game-agent/system-prompt`、`@game-agent/agent-loop` 与 `@game-agent/compaction-basic` 负责。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

宿主 profile 的当前约束。

- **依赖 `@game-agent/base`**：各控制器需要 base 中的 agent、会话、存储与 Typert 各行。
- **没有浏览器前端**：带令牌访问 `/` 会设置浏览器 cookie，但没有页面可提供。
- **没有远程 shell**：未挂载终端控制器；只应为可信客户端在 profile 补丁中加入它。
- **强制结束后残留接入文件**：宿主卸载时会删除该文件；被强制结束的进程会把它留下，但其中的令牌已失效，因为每个宿主进程都会签发新令牌。
- **单一角色接入**：每个兑换得到的 cookie 都以所有者身份操作；尚未实现按客户端区分角色。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
