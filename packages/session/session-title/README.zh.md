---
description: "日志驱动的会话标题服务（ctx.sessionTitle），支持 UTF-8 安全确定性回退标题、重命名与标题生成提供方。"
kind: "package-reference"
---

# @game-agent/session-title

[English](README.md) | 中文

## 概述

`@game-agent/session-title` 提供 `SessionTitleService`（`ctx.sessionTitle`，`inject = ['sessions', 'sessionProjections', 'agents']`），通过持久 `title` 会话投影（`titleProjectionDefinition`）管理每个会话的展示标题。在没有外部标题提供方（`register`）或人工重命名（`rename`）时，它会依据首条用户消息生成受 UTF-8 字节上限约束的确定性回退标题（`fallbackSessionTitle`），清洗不安全 OSC 终端转义序列，并通过 `./types` 与 `./client` 暴露纯类型契约。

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

### 何时选择

当会话列表或侧边栏界面需要展示持久化会话标题（`title` 投影键）并支持人工重命名与确定性兜底时，挂载 `@game-agent/session-title`。前端代码应仅从 `./client` 或 `./types` 导入纯类型声明。

### 最小配置

`@game-agent/session-title` 在 [`src/index.ts`](src/index.ts) 中强制要求全部三个正整数长度预算字段：

```yaml
- id: session-title
  name: '@game-agent/session-title'
  config:
    fallbackMaxWords: 12
    fallbackMaxBytes: 96
    maxTitleBytes: 120
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `fallbackMaxWords` | （必填） | 内置确定性回退标题允许的空白分词上限 |
| `fallbackMaxBytes` | （必填） | 内置回退标题允许的 UTF-8 字节数上限 |
| `maxTitleBytes` | （必填） | 手动重命名及提供方生成标题接受的最大 UTF-8 字节长度 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`normalize.ts` 中的 `normalizeSessionTitle` 负责剥离残留控制与 OSC 转义字符，并借助 `truncateTitleUtf8` 在不截断多字节 UTF-8 字符的前提下裁剪长度。`SessionTitleService` 统筹异步 `SessionTitleProvider` 调用（`refresh`、`register`）与即时回退生成，所有标题变化均作为持久化事件经 `foldSessionTitle` 折叠恢复。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SessionTitleService`（`ctx.sessionTitle`）、`Config`、`titleProjectionDefinition` 及服务方法 |
| [`src/normalize.ts`](src/normalize.ts) | `truncateTitleUtf8`、`normalizeSessionTitle` 与 `fallbackSessionTitle` |
| [`src/types.ts`](src/types.ts) 与 [`src/client.ts`](src/client.ts) | 纯类型 `TitleProjection` 键声明与提供方事件契约（`./types`、`./client`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话持久化与投影包组概览。
- [`@game-agent/session-projection`](../session-projection/README.zh.md) — 承载 `title` 投影的注册表服务。
- [`@game-agent/api-session-controller`](../../api/session-controller/README.zh.md) — 向远程前端暴露会话标题与重命名命令的控制器。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/session-title` 在主对话流之外独立生成和记录会话标题，不会向 agent loop 注入提示词或工具。

#### KV Cache 影响

标题元数据写入在主对话上下文之外，完全不影响系统前缀或历史消息的 KV Cache 复用。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

配置项要求与异步生成受以下前提限制：

- `Config` 必须显式提供 `fallbackMaxWords`、`fallbackMaxBytes` 与 `maxTitleBytes` 三个正整数，缺一即报错。
- 必须组合 `sessions`、`sessionProjections` 与 `agents`；未注册外部 `SessionTitleProvider` 时仅使用确定性文本截取回退策略。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
