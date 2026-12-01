---
description: "基于 ctx.fs 的面向模型 read、read_image、write、edit 与 apply_patch 工具，具备有界读取窗口、上下文 diff 与沙箱提权。"
kind: "package-reference"
---

# @game-agent/tool-fs

[English](README.md) | 中文

## 概述

`@game-agent/tool-fs` 在 `ctx.fs` 之上注册面向模型的 `read`、`read_image`、`write`、`edit` 与可选 `apply_patch` 工具。它负责参数校验、带大文件流式读取的行/字节有界窗口、`fs/observed` 与 `fs/*-intent` 策略集成、上下文 diff 呈现，以及当 `ctx.fs.sandboxMode` 启用时的快速失败沙箱提权（`sandbox_permissions` / `justification`）。`read_image` 仅在挂载 `ctx.attachments` 时注册，并检查当前模型路由是否支持图片输入。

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

将 `@game-agent/tool-fs` 与 `tools`、`fs`、`systemPrompt` 和 `workingDirectory` 一起挂载，向 agent（智能体）暴露文件读取与编辑工具。

### 何时选用

当需要标准的多工具文件操作套件（`read`、`write`、`edit` 以及可选的 `read_image` 与 `apply_patch`）、按行分段读取与统一沙箱提权时选用 `@game-agent/tool-fs`。仅当部署明确要求单一 Anthropic 风格 `str_replace_editor` 工具约定时才选用 `@game-agent/tool-str-replace-editor`。

### 最小配置

`@game-agent/base` 默认以 `applyPatch: false` 挂载 `tool-fs`；需要随 `edit` 一并启用 `apply_patch` 时设置 `applyPatch: true`：

```yaml
- id: tool-fs
  name: '@game-agent/tool-fs'
  config:
    applyPatch: true
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `read` | `boolean` | `true` | 是否注册 `read` 与 `tool:read` 系统提示词段。 |
| `readImage` | `boolean` | `true` | 当挂载 `ctx.attachments` 时是否注册 `read_image`。 |
| `write` | `boolean` | `true` | 是否注册 `write` 与 `tool:write` 系统提示词段。 |
| `edit` | `boolean` | `true` | 是否注册 `edit` 与 `tool:edit` 系统提示词段。 |
| `applyPatch` | `boolean` | `false` | 是否注册 `apply_patch` 与 `tool:apply_patch`（`@game-agent/base` 保持 `false`；模式 bundle 可启用）。 |
| `readLimit` | `number` | `2000` | 单次 `read` 调用默认及最多返回的行数。 |
| `readMaxLineLength` | `number` | `2000` | 单行截断前的最大字符数。 |
| `readMaxBytes` | `number` | `51200`（50 KiB） | 单次 `read` 调用最多返回的选中 UTF-8 字节数。 |
| `readStreamMinSize` | `number` | `10485760`（10 MiB） | 文件字节达到或超过该阈值时，`read` 从 `readText` 切换为 `streamText`。 |

Schema 定义与边界校验见 [`src/index.ts`](src/index.ts)、[`src/read.ts`](src/read.ts) 与 [`src/read-render.ts`](src/read-render.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **有界读取窗口**：`read` 先对目标执行一次 `stat`，将大小达到 `readStreamMinSize` 或未知大小的文件路由至 `ctx.fs.streamText()`，通过 `buildWindow()` 截断超长行并限制输出字节，随后发射携带最新版本号或缺失状态的 `fs/observed`。
- **受保护变更与 `apply_patch`**：`write` 与 `edit` 先查询单槽 `fs/write-intent` / `fs/edit-intent` 瀑布流，由 `ctx.fs` 原子提交并发射 `fs/observed`，再通过 `computeHunkDiffs` 计算三行上下文 diff。`apply_patch` 先运行只读的 `planPatch()` + `preflightPatch()`（不发射 `fs/observed`），在语法无效、文件缺失或 hunk 不匹配时零修改拒绝，随后再通过 `commitPatch()` 按序提交。
- **共享沙箱提权**：`FsSandboxController` 读取 `ctx.fs.sandboxMode`；若存在则要求 `ctx.sandboxPolicy`，在 schema 上声明 `sandbox_permissions` / `justification`，经由 `approveEscalation()` 门控提权审批，并将 `FS_SANDBOX_DENIED` 包装为 `[sandbox: ...]` 与提权提示标记。
- **图像准入检查**：`read_image` 嗅探 PNG/JPEG/WebP/GIF 文件头魔数，通过 `assertImageCapableRoute()` 校验活跃 LLM（大语言模型）路由，调用 `ctx.attachments.saveImage()` 落盘，并在降采样时返回坐标换算倍数提示。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口（`name`、`inject`、`Config`、`apply`），装配启用的工具 |
| [`src/read.ts`](src/read.ts)、[`src/read-render.ts`](src/read-render.ts)、[`src/read-target.ts`](src/read-target.ts) | `read` 工具、流式行/字节窗口裁剪与常规文件校验 |
| [`src/read-image.ts`](src/read-image.ts)、[`src/image-error.ts`](src/image-error.ts) | `read_image` 工具、文件头魔数嗅探、路由能力门禁与 `ImageInputError` |
| [`src/write.ts`](src/write.ts)、[`src/edit.ts`](src/edit.ts)、[`src/mutation-result.ts`](src/mutation-result.ts) | `write` 与 `edit` 工具、观测事件发射与结果构造 |
| [`src/apply-patch.ts`](src/apply-patch.ts)、[`src/patch/`](src/patch/index.ts)、[`src/apply-patch-output.ts`](src/apply-patch-output.ts)、[`src/apply-patch-presentation.ts`](src/apply-patch-presentation.ts) | `apply_patch` 工具、预检模拟、顺序提交与回放视图 |
| [`src/sandbox.ts`](src/sandbox.ts)、[`src/error.ts`](src/error.ts)、[`src/diff.ts`](src/diff.ts)、[`src/session-cwd.ts`](src/session-cwd.ts) | `FsSandboxController`、`remediateFsError()`、上下文 diff 卡片与会话 `cwd` 查找 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [文件系统分组概览](../README.zh.md) — 对比 `tool-fs` 与 `tool-fs-search`、`tool-str-replace-editor`。
- [`@game-agent/fs`](../fs/README.zh.md) — 工具消费的 `FileSystem` 服务约定与 `fs/*` 事件。
- [`@game-agent/fs-observation-policy`](../fs-observation-policy/README.zh.md) — 通过 `fs/*` 强制先读后改守卫的可选策略插件。
- [`@game-agent/fs-patch`](../fs-patch/README.zh.md) — `apply_patch` 依赖的底层补丁解析库。

-----

<a id="model-experience"></a>
## 模型体验

### `read`、`read_image`、`write`、`edit` 与 `apply_patch`

#### 模型看到什么

每个启用的工具都会注册自身的参数 schema（仅当 `ctx.fs.sandboxMode` 有定义时为 `write`、`edit` 与 `apply_patch` 附加 `sandbox_permissions` 和 `justification`）以及作用域感知的 `ctx.systemPrompt` 引导段（`tool:read`、`tool:write`、`tool:edit`、`tool:apply_patch`）。`read` 在 `<path>/<type>/<content>` XML 标签内返回带行号与截断提示的内容；`read_image` 返回元数据文本与附带 `image` 块；`write` 与 `edit` 返回简洁的确认文本；`apply_patch` 报告逐文件结果（`Added`、`Updated`、`Moved`、`Deleted`）或结构化拒绝/部分提交诊断。

#### Token 影响

行/字节窗口（`readLimit: 2000`、`readMaxBytes: 51200`、`readMaxLineLength: 2000`）限制单次读取的上下文膨胀，`write` 不回显完整写入内容，`apply_patch` 则将多文件编辑合并为单次工具调用。

#### KV Cache 影响

系统提示词段（`tool:read`、`tool:write`、`tool:edit`、`tool:apply_patch`）与工具 schema 在同一作用域（`ctx.tools.get(..., scope)`）内保持静态，只要工具集合不变即可维持跨轮次前缀缓存稳定。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前约束已在 [`src/index.ts`](src/index.ts)、[`src/patch/execute.ts`](src/patch/execute.ts) 与 [`src/read-image.ts`](src/read-image.ts) 中核实：

- `apply_patch` 默认关闭（`applyPatch: false`），且预检通过后按序提交；若某步发生系统或提供方写入故障，先前已提交的文件不会自动回滚，工具会报告部分成功并提示重新读取。
- `read_image` 仅在挂载 `ctx.attachments` 时注册，且当解析出的 LLM 路由未显式支持 `image` 输入时直接拒绝调用（`assertImageCapableRoute`）。
- 相对路径对 agent 调用基于 `ctx.workingDirectory` 解析，无 agent 的直接调用回退到 `ctx.fs` 提供方默认工作目录。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
