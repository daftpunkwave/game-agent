---
description: "credentials 包分组：密钥引用与记录存储契约（ctx.credentials）、本地文件提供方及交互式授权流程（ctx.authorization）。"
kind: "package-group"
---

# `credentials/` — 凭证存储与授权

[English](README.md) | 中文

## 概述

`credentials/` 分组将 **game-agent** 中的密钥存储、密钥消费与交互式登录流程解耦。配置与插件仅持有符号化的 `CredentialRef` 引用名或 `<scope>/<id>` 形式的 `CredentialKey` 地址，而不保存明文密钥；具体密钥值与掩码展示由 `CredentialProvider` 实现托管。需要人工参与的登录流程通过 `ctx.authorization` 注册与运行，交互界面只需渲染通知和提问。消费方在每次操作时按需解析引用，因此凭证变更后无需重启插件即可在下一次调用中生效。

## 目录

- [包含的包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包含的包

本分组由三个包组成，分别承担抽象凭证 seam、本地 YAML 与环境变量提供方以及交互式授权职责：

| 包 | 服务 / 键 | 职责 |
|---|---|---|
| [`authorization/`](authorization/README.zh.md) | `ctx.authorization`（`AuthorizationService`） | 插件自托管交互式授权流程的注册表与单键并发生命周期管理 |
| [`credentials/`](credentials/README.zh.md) | `ctx.credentials`（`CredentialProvider`） | 面向 `CredentialRef` 与 `CredentialKey` 的抽象存储、解析及 API Key 校验 seam |
| [`credentials-local/`](credentials-local/README.zh.md) | `LocalCredentialProvider` | 基于 `$GAME_AGENT_HOME/.credentials.yaml` 并叠加进程及 `.env` 回退层的本地存储提供方 |

<a id="related-documentation"></a>
## 相关文档

- [模型接入子系统](../../docs/subsystems/llm.zh.md) — 说明模型适配器如何消费 `ctx.credentials` 与 `ctx.authorization`。
- [Kernel 入门](../../docs/kernel-primer.zh.md) — 介绍能力 seam、服务注入与基于 fiber 的自动清理。
- [执行与沙箱子系统](../../docs/subsystems/execution-and-sandbox.zh.md) — 说明启动环境隔离与子进程敏感环境变量清理边界。

<a id="dev-note"></a>
## 开发备注

无。
