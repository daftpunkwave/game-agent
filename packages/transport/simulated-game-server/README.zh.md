---
description: "回环 HTTP 服务端：通过 MCP 把模拟游戏提供给 agent，每个账号一个端点，带服务凭据、账号数据 API 与可选的时钟控制 API。"
kind: "package-library"
---

# @game-agent/simulated-game-server

[English](README.md) | 中文

## 概述

`@game-agent/simulated-game-server` 在回环 HTTP 监听之后运行 `@game-agent/simulated-game`，agent 用 `game-agent run --config` 即可连上，无需改代码。每个账号有一个 MCP 端点；所有请求都要服务凭据；REST API 读写账号数据；可选的控制凭据能修改游戏时钟倍率、暂停或单步推进。用 `game-agent sim-server` 或 `startSimulatedGameServer` 启动。它是开发与测试设施，不是生产游戏服务端。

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

手动游玩时运行 CLI；测试中用 `ManualClock` 与注入的定时器调用 `startSimulatedGameServer`。

### 何时选用

需要经 MCP 端到端验证 agent 时选用：多个账号、延后到达的结算、重连后的事件游标、错误凭据、账号数据与加速时间。[`examples/simulated-game-server/`](../../../examples/simulated-game-server/README.zh.md) 提供了现成的 agent 配置。

| 接口 | 路径 | 凭据 |
|---|---|---|
| 单个账号的 MCP | `POST /accounts/{accountId}/mcp` | 服务凭据 |
| 账号目录 | `GET /service/accounts` | 服务凭据 |
| 账号数据 | `GET /service/accounts/{id}/data`、`GET`/`PUT`/`DELETE /service/accounts/{id}/data/{namespace}/{key}` | 服务凭据 |
| 游戏时钟 | `GET`/`POST /control/clock`，请求体 `{ rate?, paused?, stepMs? }` | 控制凭据 |

[账号目录](../simulated-game/README.zh.md)可为每名玩家分配公开的 `speakerRef`。例如，在 `--accounts` 文件的账号条目中设置 `"speakerRef": "player:fa715b39"`。服务端会在聊天事件的 `playerText` 中附带该标识，MCP 重连后保持不变。将 `visibility.events["chat.message"].exposeSpeakerRef` 设为 `true` 后，智能体才能接收该标识。默认可见性策略会隐藏标识。

### 调用入口

凭据通过 `Authorization: Bearer <key>` 或 `?key=<key>` 传入，请求头优先。错误以 JSON `{ error: { code, message } }` 返回。

```ts
import { startSimulatedGameServer } from '@game-agent/simulated-game-server'
import { systemClock, systemRng } from '@game-agent/ports'

const server = await startSimulatedGameServer({ serviceCredential: process.env['GAME_AGENT_SIM_SERVICE_KEY'] ?? '', baseClock: systemClock, rng: systemRng, rate: 60 })
server.accountUrl('account-1') // http://127.0.0.1:<port>/accounts/account-1/mcp
await server.close()
```

选项见 [`src/server.ts`](src/server.ts)，路由与状态码见 [`src/routes.ts`](src/routes.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

`startSimulatedGameServer` 组装 `GameClock`、`GameWorld`、`SimulatedGameService`（`GameService` 适配器）、`createMcpGameHandler`、`AccountDataStore` 与路由，然后绑定 Node `http` 监听。

### 设计要点

- **安全**：只监听回环地址；`Host` 不是回环名时返回 421，防止 DNS 重绑定。凭据至少 16 个字符，按 SHA-256 摘要用 `timingSafeEqual` 比较。未认证的请求在查找账号之前就返回 401，`redactUrl` 从日志 URL 中去掉查询参数里的凭据，请求体上限 1 MB。
- **单个定时器**：服务端只为世界的下一个到期事项排一个定时器，每次请求与时钟变化后重新排定，不轮询。
- **时间**：回执与事件按 agent 共享的基准时钟报告时间，因此任何倍率下 agent 都能算出正确的截止时间。
- 重连时应原样传回 MCP 游标。每个服务实例都会为自己的世界生成新的代际标识。来自上次启动、其他账号或旧版数字日志的游标会触发 `gap: true`，并从仍保留的最早事件开始读取。事件和指令 ID 都包含代际标识，因此即使新世界已结算相同序号的指令，查询旧指令仍返回 `unknown`。幂等记录仅在当前世界运行期间及其保留上限内有效。

### 源码导航

| 文件 | 职责 |
|---|---|
| [`src/server.ts`](src/server.ts) | 组装、回环监听、唤醒定时器 |
| [`src/routes.ts`](src/routes.ts) | MCP、服务与控制路由；错误映射 |
| [`src/credentials.ts`](src/credentials.ts) | 凭据解析、恒定时间比较、URL 打码 |
| [`src/game-service.ts`](src/game-service.ts) | `SimulatedGameService`，把 `GameWorld` 适配为 `GameService` |
| [`src/accounts-file.ts`](src/accounts-file.ts) | 供 `--accounts` 使用的 `loadAccountDirectory` |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/simulated-game`](../simulated-game/README.zh.md) — 游戏规则、时钟与账号数据存储。
- [`@game-agent/mcp-game-server`](../mcp-game-server/README.zh.md) — 每个账号端点使用的 MCP 绑定。
- [CLI](../../../apps/cli/README.zh.md) — `game-agent sim-server` 与 `game-agent run`。
- [传输子系统](../../../docs/subsystems/transport.zh.md) — 两端共用的约定。

-----

<a id="model-experience"></a>
## 模型体验

间接影响，通过 `@game-agent/transport-mcp`、`@game-agent/gateway` 与 `@game-agent/decision` 作用：这里提供的动作、快照与事件只以裁剪后的观测与可选工具的形式到达模型。

#### KV Cache 影响

无直接影响；服务端运行期间提供的动作列表保持稳定。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

- 世界状态只在内存中，重启即丢失；使用 `--data-dir` 时账号数据会保留。
- `game-agent run` 配置只能写 URL，因此这样启动的 agent 以 `?key=` 发送凭据。
- 没有限流与 TLS；服务端只面向一台可信机器。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
