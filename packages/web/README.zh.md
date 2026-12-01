---
description: "web 包分组：位于 packages/web/ 下的 ctx.web 提供方注册表、匿名 HTTP(S) 抓取提供方，以及面向模型的 web_search 与 web_fetch 工具。"
kind: "package-group"
---

# `web/` — 网页搜索与抓取

[English](README.md) | 中文

## 概述

`web` 包分组通过可替换的提供方，为 agent 提供网页搜索与页面抓取。`@game-agent/web` 注册 `ctx.web`，即一个在执行时选择提供方的搜索与抓取提供方注册表；`@game-agent/web-fetch-http` 是匿名的 HTTP(S) 抓取提供方；`@game-agent/tool-web` 向模型提供 `web_search` 与 `web_fetch`。本仓库不自带搜索提供方，部署方注册之前 `web_search` 会以 `WEB_PROVIDER_UNAVAILABLE` 失败。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

三个包分别负责提供方注册表、一个抓取提供方与面向模型的工具。

| 包目录 | 服务 / 插件 | 职责 |
|---|---|---|
| [`web/`](web/README.zh.md) | `ctx.web`（`WebRuntime`） | 搜索与抓取提供方注册表、提供方选择，以及 `listProviders` 远程方法 |
| [`web-fetch-http/`](web-fetch-http/README.zh.md) | `web-fetch-http` | 以 `http` 注册的匿名 HTTP(S) 抓取提供方 |
| [`tool-web/`](tool-web/README.zh.md) | `tool-web` | 面向模型的 `web_search` 与 `web_fetch` 工具及提示词指引 |

<a id="related-documentation"></a>
## 相关文档

- [`@game-agent/tools`](../core/tools/README.zh.md) — 网页工具所经过的工具注册表与执行流水线。
- [`@game-agent/http-proxy`](../util/http-proxy/README.zh.md) — 出站抓取遵循的进程级代理策略。
- [`@game-agent/tool-call-timeout-policy`](../guard/timeout-policy/README.zh.md) — 执行网页工具所声明的单工具时限。

<a id="dev-note"></a>
## 开发备注

无。
