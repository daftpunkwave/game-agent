---
description: "从启动环境解析进程级出站 HTTP 代理策略，并将其安装为 undici 全局分发器。"
kind: "package-library"
---

# @game-agent/http-proxy

[English](README.md) | 中文

## 概述

`@game-agent/http-proxy` 从启动环境（`http_proxy`/`HTTP_PROXY`、`https_proxy`/`HTTPS_PROXY`、`all_proxy`/`ALL_PROXY`、`no_proxy`/`NO_PROXY`）解析出站 HTTP/HTTPS 代理规则，并将其安装为 `undici` 的全局分发器，使 Node.js 内置 `fetch()` 遵循用户配置的代理。它会自动合并环回绕过列表（`localhost`、`127.0.0.1`、`::1`、`[::1]`），并始终直连 `127.0.0.0/8`、`::`、`0.0.0.0` 与 IPv4 映射的环回地址。本包还支持构建独立分发器（`createRouteDispatcher`）、查询生效路由（`proxyRouteFor`）以及生成子进程或已清空的代理环境变量（`proxyEnvironmentForChild`、`clearedProxyEnv`）。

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

在进程启动入口（`@game-agent/cli`）、需要透传或剥离代理变量的子进程启动器（`@game-agent/subprocess`），以及需要隔离回放（replay）流量的测试套件中选用 `@game-agent/http-proxy`。由于出站传输策略属于进程级单一状态，本包为纯工具库，不提供 kernel（插件内核）插件接口。

### 入口点

在发起请求前调用一次 `installProxyFromEnvironment(env, report, options?)`，并在进程退出清理时调用返回的卸载函数。五个公共函数完整签名见 [`src/index.ts`](src/index.ts)。

```ts
import { installProxyFromEnvironment, proxyRouteFor } from '@game-agent/http-proxy'

const uninstall = await installProxyFromEnvironment(launchEnv, (msg) => console.warn(msg))
const route = proxyRouteFor(new URL('https://api.example.com'))
// route.proxied ? { proxied: true, proxy, dispatcher } : { proxied: false }
await uninstall()
```

遇到不支持的协议（如 `socks5://`）或无效 URL 时，函数会通过 `report` 回调输出诊断消息而不抛错，对应协议回退为直连；调用 `uninstall()` 会恢复先前的全局分发器、策略与环境变量，并关闭所创建的 `Agent`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明策略解析、`undici` 分发器挂载与子进程环境变量覆盖逻辑；公共约定见[使用本包](#use-this-package)。

### 设计概念

本包将纯策略求值（[`src/policy.ts`](src/policy.ts)，不导入 `undici`）与进程级安装（[`src/install.ts`](src/install.ts)，动态导入 `undici`）解耦。环境变量读取遵循小写优先于大写的顺序，并跳过空白值。`resolveProxyPolicy` 优先读取对应协议的变量，其次 `ALL_PROXY`，对于 HTTPS 若自身变量为空还会回退到 `httpProxy`（但若用户为 HTTPS 显式设置了被拒绝的值则保持直连）。`installProxyFromEnvironment` 安装自定义 `Agent`，由其 `factory` 对每个源站调用 `proxyForUrl` 路由，保证环回地址与 `noProxy` 主机/端口后缀直连，同时向 `process.env` 写入规范化值并保留最外层用户原始配置供 `proxyEnvironmentForChild()` 使用。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共入口，导出安装、路由查询与子进程环境变量辅助函数 |
| [`src/install.ts`](src/install.ts) | 全局 `undici` 分发器生命周期、`createRouteDispatcher`、`proxyRouteFor`、`proxyEnvironmentForChild` 与 `clearedProxyEnv` |
| [`src/policy.ts`](src/policy.ts) | 纯策略函数 `resolveProxyPolicy`、`proxyForUrl`、`isLoopbackHost`、`bypassesProxy` 与 `LOOPBACK_NO_PROXY` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/launch-environment`](../launch-environment/README.zh.md) — 结构上满足 `EnvLookup` 的分层启动环境快照。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/http-proxy` 仅负责出站 HTTP 传输路由，不涉及任何面向模型的提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/http-proxy` 不产生任何提示词内容或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于 `undici` 分发器语义与刻意设置的隔离边界：

- **仅支持 HTTP 与 HTTPS 代理 URL**：`resolveProxyPolicy` 仅接受 `http:` 与 `https:` 代理；SOCKS（`socks:`、`socks4:`、`socks5:`、`socks5h:`）与 PAC URL 会报告诊断信息并在 Node `fetch()` 中保持直连，但 `proxyEnvironmentForChild()` 会保留用户配置的 SOCKS 值供 `curl` 等非 Node 子进程使用。
- **`no_proxy` 不支持 CIDR 网段匹配**：`bypassesProxy` 仅匹配 `*`、主机/子域名后缀及可选 `:port`，不会匹配 `10.0.0.0/8` 等 CIDR 写法。
- **不会自动跨工作线程传播**：`installProxyFromEnvironment` 仅替换当前线程的 `undici` 全局分发器；运行模型生成脚本的工作线程不会自动继承全局分发器或可能含凭证的代理 URL。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
