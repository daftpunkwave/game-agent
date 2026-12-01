---
description: "基于 ctx.fs 的面向模型 str_replace_editor 工具（view、create、str_replace、insert），支持沙箱策略强制执行与输出裁剪。"
kind: "package-reference"
---

# @game-agent/tool-str-replace-editor

[English](README.md) | 中文

## 概述

`@game-agent/tool-str-replace-editor` 在 `ctx.fs` 上注册单一 Anthropic 风格的 `str_replace_editor` 工具，支持 `view`（带行号查看或 2 层目录列举）、`create`、`str_replace`（唯一字面量匹配替换）与 `insert`。它要求绝对 `path` 参数，发射 `fs/observed` 并查询 `fs/write-intent` 与 `fs/edit-intent` 瀑布流，在超过 `maxOutputChars` 时裁剪长输出。当 `ctx.fs.sandboxMode` 有定义时，它会执行 `ctx.sandboxPolicy` 并将 `FS_SANDBOX_DENIED` 映射为 `[sandbox: ...]`，但不声明单次提权参数。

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

当 agent（智能体）需要通过单一 `str_replace_editor` 命令面操作文件时，将 `@game-agent/tool-str-replace-editor` 与 `tools` 和 `fs` 一并挂载。

### 何时选用

在预期 `str_replace_editor`（`view`、`create`、`str_replace`、`insert`）绝对路径工具约定的基准测试或测试 harness 中选用 `@game-agent/tool-str-replace-editor`。对于需要 `read_image`、`apply_patch` 或单次沙箱提权的标准 **game-agent** 组合，请改用 `@game-agent/tool-fs`。

### 最小配置

两个 `Config` 字段均为可选；省略时使用默认工具描述与 `16000` 字符输出上限：

```yaml
- id: tool-str-replace-editor
  name: '@game-agent/tool-str-replace-editor'
  config:
    maxOutputChars: 16000
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `maxOutputChars` | `number` | `16000` | `view` 返回内容在附加 `<response clipped>` 前的最大字符数。 |
| `description` | `string` | `DEFAULT_DESCRIPTION` | 附加在 `str_replace_editor` 工具 schema 上的非空模型描述文本。 |

`Config`、`DEFAULT_DESCRIPTION` 与命令参数校验见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **四命令分发**：`view` 读取带行号的文件内容（可选 1 起始 `view_range: [start, end]` 或 `[start, -1]`）或展开最多 2 层目录并跳过点文件、`node_modules` 与 `__pycache__`。`create` 拒绝覆盖已有文件（`FS_ALREADY_EXISTS`）；`str_replace` 要求唯一精确匹配（`FS_EDIT_NOT_FOUND` / `FS_AMBIGUOUS_EDIT`）；`insert` 在 `[0, lines.length]` 指定行之后插入 `new_str`。
- **策略与沙箱桥接**：`MutationPolicy` 检查 `ctx.fs.sandboxMode`；若激活则要求 `ctx.sandboxPolicy`，将解析得到的 `SandboxExecutionPolicy` 传给 `ctx.fs.writeText()`，并把 `FS_SANDBOX_DENIED` 映射为 `sandboxDenialMarker(mode)`。`str_replace` 与 `insert` 同样遵守 `fs/edit-intent` 并发射 `fs/observed`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口（`name`、`inject`、`Config`、`apply`）、`str_replace_editor` 工具与 `MutationPolicy` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [文件系统分组概览](../README.zh.md) — 对比 `tool-str-replace-editor` 与 `tool-fs`、`tool-fs-search`。
- [`@game-agent/fs`](../fs/README.zh.md) — 底层 `ctx.fs` 服务与 `fs/*` 观测/意图事件。
- [`@game-agent/tool-fs`](../tool-fs/README.zh.md) — 支持 `read_image`、`apply_patch` 与提权的模块化多工具方案。
- [`@game-agent/sandbox-policy`](../../sandbox/sandbox-policy/README.zh.md) — 当 `ctx.fs` 限制变更时解析按会话 `SandboxExecutionPolicy`。

-----

<a id="model-experience"></a>
## 模型体验

### `str_replace_editor`

#### 模型看到什么

模型看到单一 `str_replace_editor` 工具，接收 `command`（`view`、`create`、`str_replace`、`insert`）、绝对 `path` 以及可置为 `null` 的命令专用参数（`file_text`、`insert_line`、`new_str`、`old_str`、`view_range`），且本插件不向 `ctx.systemPrompt` 注入额外提示词段。输出采用类似 `cat -n` 的 6 列右对齐行号或裁剪后的目录清单。

#### Token 影响

`maxOutputChars`（默认 `16000`）对超长 `view` 输出附加 `<response clipped>` 并建议改用 `grep -n` 配合 `view_range`，避免整文件倾倒进上下文。

#### KV Cache 影响

工具定义与 `Config.description` 在插件上下文生命周期内完全静态，可保持 KV Cache 前缀稳定。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前约束已在 [`src/index.ts`](src/index.ts) 中核实：

- 通过 `isAbsolute(path)` 拒绝相对路径，且只要 `ctx.fs.sandboxMode` 有定义，插件加载时就必须存在 `ctx.sandboxPolicy`。
- 与 `@game-agent/tool-fs` 不同，不声明也不接受 `sandbox_permissions` / `justification` 提权参数。
- `view` 先通过 `ctx.fs.readText()` 读取整个常规文件，再截取 `view_range` 与 `maxOutputChars`（无流式窗口路径），非 UTF-8 二进制文件由 `ctx.fs` 拒绝。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
