---
description: "experimental 包分组：位于 packages/experimental/ 下的按需启用宿主插件，涵盖工具调用的模型审查、会话检视、历史会话检索、时间线规划与 webhook 发起的会话。"
kind: "package-group"
---

# `experimental/` — 按需启用的实验性宿主插件

[English](README.md) | 中文

## 概述

`experimental` 包分组收录按需启用的宿主插件；`packages/bundle/` 下随仓库发布的 bundle 默认都不启用其中任何一个。`auto-review`、`session-search` 与 `timeline` 各自声明了 bundle 补丁，因此 profile 可以把它们作为 bundle 层启用，其中 `session-search` 默认不在列表中显示。`tool-session-query` 为同一工作区的历史会话添加模型工具，`session-inspector` 是一个不做任何事的宿主桩，其浏览器检视器不在本仓库中，`webhook` 与 `webhook-github` 则把签名的 GitHub 投递转化为以工作区为依托的会话。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

七个包分别涵盖工具调用的模型审查、会话历史与规划，以及 webhook 发起的会话。「插件」列给出各包的 `name` 导出；没有该导出的包改为说明其入口形式。

| 包目录 | 插件 | 职责 |
|---|---|---|
| [`auto-review/`](auto-review/README.zh.md) | `experimental-auto-review` | 在 Auto 权限预设下由审查模型逐个授权工具调用；可作为 profile 的 bundle 层启用 |
| [`session-inspector/`](session-inspector/README.zh.md) | 无；`apply()` 为空 | Session Inspector 的宿主桩；浏览器检视器不在本仓库中 |
| [`session-search/`](session-search/README.zh.md) | 无；仅含补丁 | 添加内存 SQLite 会话索引与 `tool-session-query` 的 profile 层；默认不在列表中显示 |
| [`timeline/`](timeline/README.zh.md) | `timeline` | 在长时间运行的会话中以任务树、定时报告与提醒取代 todo 工具；仅含宿主部分；可作为 profile 的 bundle 层启用 |
| [`tool-session-query/`](tool-session-query/README.zh.md) | `tool-session-query` | 检索、溯源并读取调用方工作区历史会话的面向模型工具 |
| [`webhook/`](webhook/README.zh.md) | `WebhookRuntime`（默认导出的 `Service`） | 创建以工作区为依托的会话的即发即弃规则运行时（`ctx.webhookRuntime`） |
| [`webhook-github/`](webhook-github/README.zh.md) | `webhook-github` | 把投递分发给 `ctx.webhookRuntime` 的签名 GitHub HTTP 路由 |

<a id="related-documentation"></a>
## 相关文档

- [`packages/`](../README.zh.md) — 全部包分组与分层规则的索引。
- [`@game-agent/session-query`](../session-query/session-query/README.zh.md) — 会话历史工具背后的 `ctx.sessionQuery` 约定。
- [`@game-agent/permission-presets`](../interaction/permission-presets/README.zh.md) — `auto-review` 向其中添加 Auto 预设的权限预设注册表。
- [`@game-agent/host-webserver`](../host/webserver/README.zh.md) — 承载 GitHub webhook 路由的 Web 服务器。

<a id="dev-note"></a>
## 开发备注

无。
