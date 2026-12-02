---
description: "叠在 @game-agent/host-app 之上的浏览器套件：提供构建好的前端页面，挂载浏览器插件清单，并在默认浏览器中打开访问地址。"
kind: "package-bundle"
---

# @game-agent/web-app

[English](README.md) | 中文

## 概述

`@game-agent/web-app` 把 `@game-agent/host-app` 的常驻宿主变成浏览器应用。内置的 `web` 配置依次组合 `@game-agent/base`、`@game-agent/host-app` 和本套件；`game-agent --profile web` 默认绑定 `127.0.0.1:3080`，打印带启动令牌的访问地址，保存到 `$GAME_AGENT_HOME/attach/web.url`，并在默认浏览器中打开。页面可以查看会话与工作区、阅读对话、发送消息，以及回答审批和提问。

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

### 在配置中使用本套件

先构建：页面是 `apps/web` 的 Vite 产物，每个浏览器插件是 tsdown 产物，`pnpm build` 会同时生成两者。然后启动内置的 `web` 配置，或在 `gameAgent.profile.bundles` 中选择这三个套件：

```json
{
  "name": "game-agent-profile-web",
  "private": true,
  "dependencies": {},
  "gameAgent": {
    "profile": {
      "bundles": ["@game-agent/base", "@game-agent/host-app", "@game-agent/web-app"]
    }
  }
}
```

```sh
pnpm build
pnpm game-agent --profile web
pnpm game-agent --profile web --no-open --port 0
```

命令行参数与宿主相同，另加 `--no-open`。打开打印出的地址时，令牌会换成一个可以回答审批和提问的 Cookie，然后加载页面。

### 得到什么

[`game-agent.patch.yml`](game-agent.patch.yml) 修改下层的这些行，并插入其余各行：

| 补丁目标 / 插件 | 作用 | 说明 |
|---|---|---|
| `host-startup`（禁用） | 命令行只解析一次 | 由 `web-startup` 取代 |
| `host-runtime`（覆盖） | 访问地址 | 重写配置，`accessFileName: web`，同一台机器上的 host 配置与 web 配置各用各的访问文件 |
| `web-startup`（`@game-agent/web-app/startup`） | 解析命令行 | 宿主参数加 `--no-open`；提供 `ctx.hostStartup` 与 `ctx.webStartup` |
| `web-runtime`（`@game-agent/web-app`） | 前端与浏览器交接 | 通过 `frontend-static` 兜底路由提供 `apps/web/dist`；提供 `ctx.webApp`；注册 `GAME_AGENT_WEB_URL`；配置树就绪后打开第一个可打开的入口地址，SSH 会话中不打开 |
| `client-hmr` | 插件事件 | 插件图变化、同步的配置与重建的产物推送到页面 |
| `modules` 与各 `ui-*` 行 | 浏览器插件清单 | 每行的包都声明了 `gameAgent.client`；`modules` 扫描配置树，组装页面启动数据，并提供 `/plugins/<id>/client.js` |

`web-runtime` 的 `Config` 字段有 `openBrowser`（默认 `true`）、`surfaceContext`（默认 `true`）和 `publicUrl`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

### 设计思路

[`src/startup.ts`](src/startup.ts) 用宿主套件的 `hostCommand` 建命令、加上 `--no-open`，用 `resolveHostOptions` 校验共享参数，并同时提供两个服务，因此宿主各行读到的值与在 host 配置中一致。[`src/index.ts`](src/index.ts) 在挂载时按 `@game-agent/web-frontend` 包清单定位前端；`dist/` 是否存在由兜底路由在请求时判断。浏览器交接等待加载器与启动审计完成，重新收集入口地址，在清理过环境变量的子进程里运行 `open` 包；失败时的报错不含带令牌的地址。

### 源码地图

| 文件 | 作用 |
|---|---|
| [`game-agent.patch.yml`](game-agent.patch.yml) | 叠在 `@game-agent/host-app` 之上的配置补丁 |
| [`package.json`](package.json) | 声明 `gameAgent.bundle.patch`；导出 `.` 与 `./startup` |
| [`src/index.ts`](src/index.ts) | `web-runtime` 插件（`Config`、`WebApp`、`apply`，测试替换点在 `internals`） |
| [`src/startup.ts`](src/startup.ts) | `web-startup` 插件 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/host-app`](../host-app/README.zh.md) — 本套件所叠的宿主套件。
- [`@game-agent/client-web`](../../client/web/README.zh.md) — 页面的启动外壳。
- [`@game-agent/client-modules`](../../client/modules/README.zh.md) — 插件清单、启动数据与 `/plugins` 路由。
- [`apps/web`](../../../apps/README.zh.md) — 页面的 Vite 构建。

-----

<a id="model-experience"></a>
## 模型体验

只通过下层间接体现；本套件不增加面向模型的插件。智能体运行的命令可以看到 `GAME_AGENT_WEB_URL` 环境变量。

#### KV Cache 影响

无；浏览器各行不改变模型请求。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

- **需要先构建**：没有 `pnpm build` 时页面缺失、插件请求失败；宿主仍然提供 API。
- **第一批面板**：会话、工作区、对话、审批、提问、工具与设置。其余面板随后续改动加入。
- **单一角色**：与 `@game-agent/host-app` 相同，每个换到的 Cookie 都以所有者身份操作。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作背景——点击展开</summary>

无。

</details>
