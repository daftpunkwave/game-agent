---
description: "test-support 包组：面向 game-agent 测试的测试脚手架、jsdom 客户端测试运行时、模拟 LLM 服务器、Remote 流量 mock、重放插件与快照测试套件。"
kind: "package-group"
---

# test-support/ — 测试脚手架、模拟与重放

[English](README.md) | 中文

## 概述

`test-support` 包组提供在 Vitest 集成测试中使用的测试辅助库、jsdom 插槽与整机客户端测试运行时、HTTP 模拟服务器、Typert Remote 流量 mock、录制重放插件、冒烟测试运行器以及 ACP 快照套件。调用方可通过这些代码包在不依赖在线模型凭据或外部副作用的情况下运行确定性的智能体循环、浏览器界面、工具与协议测试。

## 目录

- [代码包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 代码包

`packages/test-support/` 下的全部八个包均服务于自动化测试与冒烟验证；其中六个为库包，`llm-replay` 与 `client-runtime` 以插件形式挂载。

| 代码包 | 职责 |
|---|---|
| [`agent-loop-testkit/`](agent-loop-testkit/README.zh.md) | 为智能体循环测试提供收件箱、模型与工作目录夹具桩。 |
| [`client-runtime/`](client-runtime/README.zh.md) | 面向浏览器功能测试的 jsdom slot 与整机客户端测试运行时。 |
| [`llm-mock-server/`](llm-mock-server/README.zh.md) | 启动确定性的 OpenAI 兼容 HTTP 模拟 LLM 服务器与错误模拟。 |
| [`llm-replay/`](llm-replay/README.zh.md) | 使用录制的 JSONL 记录拦截 `llm/stream` 调用的内核插件。 |
| [`loader-smoke/`](loader-smoke/README.zh.md) | 启动示例配置并运行单轮夹具检查以支持冒烟测试套件。 |
| [`remote-mock/`](remote-mock/README.zh.md) | 在客户端测试中替代宿主，提供按端点命名的一元应答、流脚本与调用日志。 |
| [`session-snapshot/`](session-snapshot/README.zh.md) | 定义包含标准化会话日志与工作区捕获的 ACP 快照测试套件。 |
| [`tool-testkit/`](tool-testkit/README.zh.md) | 在测试容器内执行模型工具与夹具并提供受限断言支持。 |

<a id="related-documentation"></a>
## 相关文档

- [测试指南](../../docs/testing.zh.md) — 说明测试分层、夹具与仓库验证门禁。
- [Core 包组](../core/README.zh.md) — 说明由本组脚手架测试的 `agent-loop` 与 `tools`。

<a id="dev-note"></a>
## 开发备注

无。
