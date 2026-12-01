---
description: "由客户端代码预览与宿主读取工具提示共享的单一文件扩展名到语法高亮语言映射表。"
kind: "package-library"
---

# @game-agent/util-code-language

[English](README.md) | 中文

## 概述

`@game-agent/util-code-language` 维护由 **game-agent** 客户端代码/差异预览与宿主读取工具（`@game-agent/tool-fs`）共享的单一文件扩展名到语法高亮语言映射表。`languageForPath` 忽略大小写地将路径末尾扩展名映射为规范语法 ID（如 `typescript`、`shellscript`、`markdown`）；`readLangHintForPath` 返回已录制会话约定的简短持久化 `lang` 提示（如 `ts`、`sh`、`md`、`ps1`）。未收录后缀、`Makefile` 等无扩展名文件以及证书/锁文件返回 `undefined`，使上层界面回退为纯文本渲染。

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

### 适用场景

当需要将文件名映射为高亮器语法 ID（`languageForPath`）、读取受支持后缀列表（`CODE_HIGHLIGHT_EXTENSIONS`）或生成持久化的读取卡片 `lang` 提示（`readLangHintForPath`）时，选用 `@game-agent/util-code-language`（由 `@game-agent/tool-fs` 与客户端代码预览注册表消费）。本包为纯查询库，不提供 kernel（插件内核）插件接口。

### 入口点

向 `languageForPath` 或 `readLangHintForPath` 传入文件名或 POSIX/Windows 路径。完整扩展名映射表见 [`src/index.ts`](src/index.ts)。

```ts
import { CODE_HIGHLIGHT_EXTENSIONS, languageForPath, readLangHintForPath } from '@game-agent/util-code-language'

languageForPath('C:\\dir\\main.PS1') // 'powershell'
readLangHintForPath('src/app.tsx') // 'tsx'
languageForPath('.gitignore') // undefined
CODE_HIGHLIGHT_EXTENSIONS.includes('ts') // true
```

当路径最后一段没有可识别扩展名时，两个函数均返回 `undefined`，调用方按纯文本处理。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明查表隔离与短 ID 兼容机制；公共约定见[使用本包](#use-this-package)。

### 设计概念

`LANGUAGE_EXTENSIONS` 按规范 Shiki 语法 ID 分组记录小写扩展名（不含点号），并将其展开为 `Map` 实例 `LANGUAGES`，确保 `foo.constructor` 或 `foo.__proto__` 等 `Object.prototype` 键名安全未命中，而不会解析出继承属性。`extensionForPath` 取最后一个 `/` 或 `\` 之后基名中最后一个点号后的小写后缀，因此 `.env` 映射为 `dotenv`，而未收录的点文件返回 `undefined`。`readLangHintForPath` 先检查 `READ_LANG_BY_EXTENSION` 覆写项（`tsx`、`jsx`、`tf`、`tfvars`、`gradle`），再回退至 `SHORT_BY_LANGUAGE`，以兼容既有会话中的持久化提示值。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `CODE_HIGHLIGHT_EXTENSIONS`、`languageForPath`、`readLangHintForPath` 与扩展名映射表 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/tool-fs`](../../fs/tool-fs/README.zh.md) — 持久化写入 `readLangHintForPath` 提示的宿主读取工具。

-----

<a id="model-experience"></a>
## 模型体验

通过 `@game-agent/tool-fs` 间接产生影响：`readLangHintForPath` 为读取工具结果提供简短的 `lang` 提示，无需在模型提示词中嵌入完整语言表。

#### KV Cache 影响

无。`@game-agent/util-code-language` 仅包含静态确定性查询表，不注入提示词指令或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于刻意筛选的扩展名注册表设计：

- **仅基于扩展名识别**：仅检查基名最后一个点号后的后缀；不支持 `Makefile`、`Dockerfile` 等无扩展名文件及基于内容特征的语言探测。
- **精选而非穷尽的语言列表**：仅解析 `LANGUAGE_EXTENSIONS` 收录的后缀；证书与锁文件后缀（`pem`、`crt`、`key`、`cer`、`lock`）及未收录扩展名均返回 `undefined`。
- **持久化 `lang` 提示不可随意更名**：`READ_LANG_BY_EXTENSION` 与 `SHORT_BY_LANGUAGE` 的返回值已与历史会话记录绑定，不可在不迁移消费方的前提下修改。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
