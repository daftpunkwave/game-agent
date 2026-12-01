---
description: "抽象 ctx.fileReferences Service Definition、共享 @file 补全语法以及 FILE_REFERENCE_PROMPT 模型指引。"
kind: "package-reference"
---

# @game-agent/file-reference

[English](README.md) | 中文

## 概述

`@game-agent/file-reference` 定义 `FileReferenceService` seam（`ctx.fileReferences`）、浏览器安全的 `@file` 词法辅助函数（`activeAtToken`、`formatFileMention`）以及 `FILE_REFERENCE_PROMPT` 模型指引字符串。UI 前端使用该词法解析 `@path` 或 `@"path with spaces` 光标令牌，通过 `ctx.fileReferences.list()` 查询纯路径候选并插入引用，而无需向浏览器包引入宿主机文件系统代码。运行时需挂载 `@game-agent/file-reference-local` 等提供方以实现 `ctx.fileReferences`。引用在提示词（prompt）中保持纯文本，不会自动内联文件内容。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

在客户端编辑器中导入 `@game-agent/file-reference/grammar` 与 `./types`，或在后端继承 `FileReferenceService` 以提供 `ctx.fileReferences`。

### 何时选用

在构建解析 `@` 文件补全的宿主或客户端界面，或实现自定义 `FileReferenceService` 提供方（例如面向远程工作区）时依赖 `@game-agent/file-reference`。实际部署应挂载 `@game-agent/file-reference-local`，而非单独挂载本抽象 seam。

### 最小配置

`@game-agent/file-reference` 导出无插件 `Config` 的抽象 `Service` 子类（`super(ctx, 'fileReferences')`），并提供独立的词法辅助模块（`./grammar`）与类型入口（`./types`）：

```ts
import { activeAtToken, formatFileMention } from '@game-agent/file-reference/grammar'

const token = activeAtToken('check @"src/my ', 15)
const inserted = formatFileMention({ path: 'src/my file.ts', kind: 'file' }, token?.quoted ?? false)
```

`FileReferenceService`、`FILE_REFERENCE_PROMPT`、`ActiveAtToken` 与 `FileReferenceCandidate` 详见 [`src/index.ts`](src/index.ts)、[`src/grammar.ts`](src/grammar.ts) 与 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本包将 kernel（插件内核）服务注册与浏览器安全的 `@` 词法解析拆分开来，使宿主控制器与 Web 或终端客户端共用同一套引用语法。

### 设计理念

- **纯路径服务契约**：`FileReferenceService` 仅声明可取消方法 `list(agent, query, signal)`，返回 `FileReferenceCandidate[]`（`{ path, kind: 'file' | 'directory' }`）。
- **带引号与普通引用词法**：[`src/grammar.ts`](src/grammar.ts) 仅在行首或空白符之后识别 `@`（忽略邮箱地址等中间的 `@`），在格式化目录补全时保持 `@"dir/` 的未闭合引号以便继续向下补全，并在路径包含控制字符或双引号 `"` 时返回 `undefined`。
- **统一模型指引**：`FILE_REFERENCE_PROMPT` 约定模型如何解释 `@` 前缀路径、尾部斜杠目录及带引号路径，并要求模型在调用 `read` 前不得声称已检查文件内容。

### 源码导航

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `FileReferenceService` 抽象类、`Context['fileReferences']` 声明扩展与 `FILE_REFERENCE_PROMPT` |
| [`src/grammar.ts`](src/grammar.ts) | 浏览器安全的 `./grammar` 入口（`activeAtToken`、`formatFileMention`） |
| [`src/types.ts`](src/types.ts) | 纯类型 `./types` 入口（`ActiveAtToken`、`FileReferenceCandidate`） |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [上下文分组总览](../README.zh.md) — 对比各个上下文注入与文件/会话引用服务。
- [`@game-agent/file-reference-local`](../file-reference-local/README.zh.md) — 挂载 `FILE_REFERENCE_PROMPT` 的本地文件系统 `FileReferenceService` 提供方。
- [`@game-agent/api-session-controller`](../../api/session-controller/README.zh.md) — 通过 `fileReferences` Remote 命名空间暴露 `ctx.fileReferences`。

-----

<a id="model-experience"></a>
## 模型体验

### FILE_REFERENCE_PROMPT

#### 模型看到什么

当提供方（如 `@game-agent/file-reference-local`）结合 `read` 工具注入 `FILE_REFERENCE_PROMPT` 时，模型会看到一段说明：`@` 前缀令牌表示用户显式引用的路径（相对工作区根目录或宿主机绝对路径），末尾 `/` 表示需要列出内容的目录，普通文件须先调用 `read` 才可声称已查看，`@"..."` 用于包含空格的路径。

#### Token 影响

该指引文本为固定的约 65 token 段落；`@` 自动补全候选项本身不会进入提示词，仅当用户确认插入某条路径字符串时才作为普通文本进入用户消息。

#### KV Cache 影响

`FILE_REFERENCE_PROMPT` 是编译期常量字符串，在静态系统提示词分段中挂载时可稳定保持前缀 KV Cache 复用。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts) 与 [`src/grammar.ts`](src/grammar.ts) 源码验证的当前限制如下：

- 仅提供抽象 `FileReferenceService` seam 与语法辅助函数；运行时必须配合 `@game-agent/file-reference-local` 或其他提供方以提供 `ctx.fileReferences`。
- 当候选路径包含 ASCII/C1 控制字符或字面双引号（`"`）时，`formatFileMention()` 返回 `undefined`。
- 引用在提示词中始终只是纯路径文本；`@file` 令牌不会自动附加或内联文件内容。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
