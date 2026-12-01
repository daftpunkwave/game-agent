---
description: "用于启动测试智能体、标准化日志、脱敏 ID 并捕获工作区变更的 ACP 快照测试套件。"
kind: "package-library"
---

# @game-agent/session-snapshot

[English](README.md) | 中文

## 概述

`@game-agent/session-snapshot` 导出 `defineAcpSnapshotSuite`、`launchAcpTestAgent`、`runScenario`、`parseSnapshotManifest`、`normalizeSessionLog`、`redactSessionSnapshotIds` 与 `captureWorkspaceSnapshot`，用于完整的 ACP 会话回归测试。测试套件将其与 `@game-agent/llm-replay` 配合，以验证确定性的多轮对话记录与工作区状态变更。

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

### 何时使用

需要回归测试完整 ACP 会话、清单驱动场景、标准化转录日志与工作区文件输出时使用 `@game-agent/session-snapshot`；单个工具的隔离断言请使用 `@game-agent/tool-testkit`。

### 入口点

通过 `defineAcpSnapshotSuite` 定义由清单驱动的回归套件；场景钩子与脱敏规则见 [`src/index.ts`](src/index.ts) 与 [`src/suite.ts`](src/suite.ts)。

```ts
import { defineAcpSnapshotSuite, parseSnapshotManifest } from '@game-agent/session-snapshot'
```

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

智能体启动、清单解析、ID 脱敏、会话文件捕获与工作区快照分别位于 `src/` 下的独立模块中。

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 套件运行器、标准化与捕获模块的统一公共导出 |
| [`src/suite.ts`](src/suite.ts) | `defineAcpSnapshotSuite` 与 `runScenario` 编排逻辑 |
| [`src/launcher.ts`](src/launcher.ts) | `launchAcpTestAgent` 子进程启动连接 |
| [`src/manifest.ts`](src/manifest.ts) | `parseSnapshotManifest` 解析器与场景校验器 |
| [`src/normalize.ts`](src/normalize.ts) | `normalizeSessionLog` 会话日志标准化 |
| [`src/identity.ts`](src/identity.ts) | `redactSessionSnapshotIds` 确定性 ID 脱敏 |
| [`src/workspace.ts`](src/workspace.ts) | `captureWorkspaceSnapshot` 工作区状态对比捕获 |
| [`src/session-files.ts`](src/session-files.ts) | 会话 JSONL 产物读取辅助函数 |
| [`src/rig.ts`](src/rig.ts) | 测试环境初始化与清理辅助函数 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [LLM Replay 包](../llm-replay/README.zh.md) — 与快照场景配套的确定性流重放。
- [测试指南](../../../docs/testing.zh.md) — 快照更新与验证工作流。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `@game-agent/session-snapshot` 在提示词构建管线之外捕获和比对会话输出。

#### KV Cache 影响

快照测试通过 `llm-replay` 针对录制流运行，对线上提供方 KV cache 无影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 确定性脱敏依赖 `redactSessionSnapshotIds` 识别运行时生成的已知动态 ID 模式。

### 开发备注

<a id="dev-note"></a>

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
