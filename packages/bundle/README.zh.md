---
description: "bundle 包分组：由 game-agent --profile 组合的声明式 game-agent.patch.yml 配置补丁层（base、headless、host-app、web-app、sdk-app、sdk-minimal）。"
kind: "package-group"
---

# `bundle/` — 声明式 Profile 组合包

[English](README.md) | 中文

## 概述

`bundle` 包分组提供在 `package.json` 中声明了 `gameAgent.bundle.patch` 的声明式 profile 补丁层。`@game-agent/base` 在空根列表上插入共享的 86 行核心栈，`@game-agent/headless` 叠加其上提供无 HTTP 的单次直连 CLI 执行，`@game-agent/host-app` 运行常驻远程宿主，`@game-agent/web-app` 叠加在 `host-app` 之上提供浏览器 UI，`@game-agent/sdk-app` 与 `@game-agent/sdk-minimal` 则通过 stdio JSON-RPC 服务 SDK 客户端。用户可在 `$GAME_AGENT_HOME/profiles/<name>/package.json` 的 `gameAgent.profile.bundles` 中声明组合包；发现与组合由 `@game-agent/app-boot` 负责。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

`packages/bundle/` 下包含六个工作区 bundle，各自通过 `gameAgent.bundle.patch` 导出 `./game-agent.patch.yml`。

| 包目录 | 类型 | 职责 |
|---|---|---|
| [`base/`](base/README.zh.md) | `package-bundle` | 共享的 86 行核心 profile 层（kernel 服务、工具、存储、LLM、压缩、沙箱与 subagent） |
| [`headless/`](headless/README.zh.md) | `package-bundle` | 叠加于 `@game-agent/base` 之上的单次 CLI（命令行界面）任务 bundle（`headless-startup` + `headless-runner`） |
| [`host-app/`](host-app/README.zh.md) | `package-bundle` | 叠加于 `@game-agent/base` 之上的常驻宿主：回环监听、启动令牌接入、远程会话 API、打印并保存接入地址（`game-agent --profile host`） |
| [`web-app/`](web-app/README.zh.md) | `package-bundle` | 叠加于 `@game-agent/host-app` 之上的浏览器 UI bundle：提供 `apps/web/dist`、挂载浏览器客户端插件并打开接入地址（`game-agent --profile web`） |
| [`sdk-app/`](sdk-app/README.zh.md) | `package-bundle` | 叠加于 `@game-agent/base` 之上的 SDK profile：启动插件加 stdio JSON-RPC 服务端（`game-agent --profile sdk`） |
| [`sdk-minimal/`](sdk-minimal/README.zh.md) | `package-bundle` | 独立的最小 SDK 树：一条 Messages API 路由、持久 shell、图片读取、JSONL 会话 |

<a id="related-documentation"></a>
## 相关文档

- [API、SDK、Host、Boot 与 Bundles](../../docs/subsystems/api-and-sdk.zh.md) — 组合包如何与 `app-boot` 及 `apps/cli` 协同工作。
- [`apps/cli`](../../apps/cli/README.zh.md) — `--profile`、`--from-default-profile`、`--patch` 与 `--dump-config` 启动器参数说明。
- [`@game-agent/app-boot`](../boot/app-boot/README.zh.md) — `PROFILE_TEMPLATES`（`web`、`headless`、`host`、`sdk`、`sdk-minimal`）、`loadProfile` 与 `composeEntries`。

<a id="dev-note"></a>
## 开发备注

无。
