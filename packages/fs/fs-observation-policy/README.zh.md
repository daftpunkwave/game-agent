---
description: "纯事件型 fs-observation-policy 插件，通过 fs/* 事件按会话强制先读后改、缺失检查创建与版本过期守卫。"
kind: "package-reference"
---

# @game-agent/fs-observation-policy

[English](README.md) | 中文

## 概述

`@game-agent/fs-observation-policy` 是一个仅监听事件的 kernel（插件内核）插件（`inject = []`），无需注册服务即可为 `ctx.fs` 强制先读后改与防盲覆写策略。它通过 `fs/observed` 记录每个会话对各个 `targetKey` 的存在状态（`FsVersion`）或确认缺失状态，并接管单槽瀑布流 `fs/write-intent`、`fs/edit-intent` 与 `fs/delete-intent`。未观测的编辑或删除会以 `FS_NOT_OBSERVED` 拒绝，确认缺失的编辑以 `FS_NOT_FOUND` 拒绝，未观测的写入强制 `createIfAbsent`。`@game-agent/base` 默认以 `disabled: true` 挂载。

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

当基于 `ctx.fs` 的工具必须在覆盖、编辑或删除前要求先观测文件时，在 profile 中启用 `@game-agent/fs-observation-policy`。

### 何时选用

当 agent（智能体）会话绝不能覆盖未读取过的已有文件，或在编辑/删除前必须在同一会话中先读取或创建该文件时选用 `@game-agent/fs-observation-policy`。若部署允许直接无守卫变更，则省略或保持禁用（`@game-agent/base` 默认如此）。

### 最小配置

本插件不定义 `Config` 模式；启用 `@game-agent/base` 中的对应行或在 `game-agent.patch.yml` 中插入：

```yaml
- id: fs-observation-policy
  name: '@game-agent/fs-observation-policy'
  disabled: false
```

`ObservedStateGate` 与 `FsObservationActor` 见 [`src/index.ts`](src/index.ts) 与 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **弱引用会话状态**：`ObservedStateGate` 维护按 `actor?.agent?.session` 与 `target.targetKey` 索引的 `WeakMap<object, Map<string, FsObservation>>`，使被回收的会话自动释放内存，同时通过 `ctx.effect` 在 HMR（热模块替换）重载时清空状态。
- **单槽瀑布流接管**：`fs/write-intent`、`fs/edit-intent` 与 `fs/delete-intent` 监听器不调用 `next()`，并将同步逻辑包裹在 `Promise.resolve().then(...)` 中确保异常规范拒绝。未观测或确认缺失的写入返回 `{ kind: 'createIfAbsent' }`，已观测存在的写入返回 `{ kind: 'replaceIfVersion', version }`，编辑与删除则要求存在 `'present'` 观测记录。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `ObservedStateGate`、`name` 及注册四个 `fs/*` 事件监听器的 `apply()` |
| [`src/types.ts`](src/types.ts) | 缩窄 `actor?.agent?.session` 的最小结构类型 `FsObservationActor` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [文件系统分组概览](../README.zh.md) — 对比 `fs-observation-policy` 与 `ctx.fs` 提供方及工具包。
- [`@game-agent/fs`](../fs/README.zh.md) — 声明 `fs/*` 事件与 `FS_NOT_OBSERVED` / `FS_STALE_VERSION` 错误码。
- [`@game-agent/tool-fs`](../tool-fs/README.zh.md) — 在读取和变更时发射 `fs/observed` 并派发 `fs/*-intent` 瀑布流。
- [`@game-agent/tool-str-replace-editor`](../tool-str-replace-editor/README.zh.md) — 与 `fs/observed`、`fs/write-intent` 及 `fs/edit-intent` 集成。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-fs` 与 `@game-agent/tool-str-replace-editor` 在启用后拦截未读取覆写、未读取编辑/删除与过期编辑，并返回可修复的 `FS_NOT_OBSERVED`、`FS_NOT_FOUND` 或 `FS_STALE_VERSION` 错误提示模型先读取文件。

#### KV Cache 影响

自身无直接影响；`@game-agent/fs-observation-policy` 不注册系统提示词或工具模式。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/index.ts`](src/index.ts) 中核实：

- 在 `@game-agent/base` 中默认禁用（`disabled: true`），profile 必须显式设置 `disabled: false` 才会强制先读后改守卫。
- 观测状态仅保存在内存中（按 `Session` 实例弱引用存储），进程重启或会话回放后不会持久化恢复，除非重新读取文件。
- 归属者提取读取 `actor?.agent?.session`；无 agent 的直接工具调用会将 `owner` 解析为 `undefined`，从而在 `editIntent` / `deleteIntent` 抛出 `FS_NOT_OBSERVED`，并在写入时始终返回 `createIfAbsent`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
