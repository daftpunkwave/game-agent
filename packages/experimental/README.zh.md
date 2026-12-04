---
description: "experimental 包分组：按需启用的宿主插件与浏览器视图，涵盖工具调用审查、会话检视与度量、历史检索、任务时间线及 webhook 发起的会话。"
kind: "package-group"
---

# `experimental/` — 按需启用的实验插件

[English](README.md) | 中文

## 概述

`experimental` 分组收录按需启用的宿主插件和浏览器视图；`packages/bundle/` 下发布的 bundle 默认不启用它们。`auto-review`、`session-search` 与 `timeline` 声明 bundle 补丁，Session Inspector 和 Client UI Stats 则可通过插件行选择。`tool-session-query` 为历史会话添加模型工具，浏览器插件提供请求检视、任务时间线与运行度量，不替换主对话布局。`webhook` 与 `webhook-github` 将签名投递转化为以工作区为依托的会话。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

八个包分别涵盖工具调用的模型审查、会话检视与度量、历史与规划，以及 webhook 发起的会话。「插件」列给出各包的 `name` 导出；没有该导出的包改为说明其入口形式。

展示资源提供本地化标题和说明，不另设详情页。包专属图标有意缺省：插件元数据不设置可选图标，现有设置卡片使用文字标签。详细用法由各包的 README 维护。

| 包目录 | 插件 | 职责 |
|---|---|---|
| [`auto-review/`](auto-review/README.zh.md) | `experimental-auto-review` | 在 Auto 权限预设下由审查模型逐个授权工具调用；可作为 profile 的 bundle 层启用 |
| [`client-ui-stats/`](client-ui-stats/README.zh.md) | 空宿主 `apply()`；浏览器 `apply` | 可选的 Statistics 对话视图，展示轮次与步骤度量 |
| [`session-inspector/`](session-inspector/README.zh.md) | 空宿主 `apply()`；浏览器 `apply` | 右侧 Sidebar 中可选的原始 Session 日志和实时 Chat 节点检视 |
| [`session-search/`](session-search/README.zh.md) | 无；仅含补丁 | 添加内存 SQLite 会话索引与 `tool-session-query` 的 profile 层；默认不在列表中显示 |
| [`timeline/`](timeline/README.zh.md) | `timeline` | 任务树、定时报告、提醒与浏览器检视；作为 profile 的 bundle 层启用时取代 todo |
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
