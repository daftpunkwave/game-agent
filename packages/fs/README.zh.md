---
description: "fs 包分组：抽象 ctx.fs seam、本地与沙箱后端、先读后改观测策略、补丁解析与面向模型的文件工具。"
kind: "package-group"
---

# fs/ — 文件系统 Seam、策略与工具

[English](README.md) | 中文

## 概述

`fs/` 包分组将抽象的 `ctx.fs` 文件系统能力 seam 与具体存储后端、写入围栏、先读后改守卫、补丁解析及面向模型的工具分离。`@game-agent/fs` 定义 `FileSystem`（`ctx.fs`）、不透明目标/版本令牌、`FsError` 与 `fs/*` 观测（observation）事件。`@game-agent/fs-local` 与 `@game-agent/fs-sandbox` 在宿主机文件系统上实现该 seam，`@game-agent/fs-observation-policy` 附加版本过期检查，而 `@game-agent/tool-fs`、`@game-agent/tool-fs-search` 与 `@game-agent/tool-str-replace-editor` 向模型暴露工具。搜索工具通过 `ctx.subprocess` 运行 `@vscode/ripgrep`，不经由 `ctx.fs`。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

八个包分别承担文件系统 seam、后端实现、策略插件、纯函数补丁库与面向模型工具：

| 包目录 | 角色 / 键 | 职责 |
|---|---|---|
| [`fs/`](fs/README.zh.md) | `ctx.fs` | 抽象 `FileSystem` 服务约定、不透明 `FsTarget`/`FsVersion` 类型、`FsError` 与 `fs/*` 事件 |
| [`fs-local/`](fs-local/README.zh.md) | `LocalFileSystem`（`ctx.fs`） | 无围栏的宿主机文件系统后端，提供按目标串行锁、原子写入与 `chokidar` 文件监听 |
| [`fs-sandbox/`](fs-sandbox/README.zh.md) | `SandboxedFileSystem`（`ctx.fs`） | 基于 `LocalFileSystem` 的按调用 `ctx.sandboxPolicy` 写入围栏封装，拒绝越界变更 |
| [`fs-observation-policy/`](fs-observation-policy/README.zh.md) | `fs-observation-policy` | 仅监听 `fs/*` 事件的策略插件，按会话强制先读后改与版本新鲜度守卫 |
| [`fs-patch/`](fs-patch/README.zh.md) | 库包 | 纯函数 Codex 风格补丁解析器（`parsePatch`）与 LF 文本 hunk 应用器（`applyHunks`） |
| [`tool-fs/`](tool-fs/README.zh.md) | `tool-fs` | 基于 `ctx.fs` 的面向模型 `read`、`read_image`、`write`、`edit` 与 `apply_patch` 工具 |
| [`tool-fs-search/`](tool-fs-search/README.zh.md) | `tool-fs-search` | 通过 `ctx.subprocess` 启动 `@vscode/ripgrep` 的面向模型 `glob` 与 `grep` 发现工具 |
| [`tool-str-replace-editor/`](tool-str-replace-editor/README.zh.md) | `tool-str-replace-editor` | 基于 `ctx.fs` 的面向模型 `str_replace_editor` 工具（`view`、`create`、`str_replace`、`insert`） |

<a id="related-documentation"></a>
## 相关文档

- [执行与沙箱子系统](../../docs/subsystems/execution-and-sandbox.zh.md) — 说明 `ctx.fs` 与沙箱策略、子进程及 Shell 层的协作关系。
- [`@game-agent/sandbox-policy`](../sandbox/sandbox-policy/README.zh.md) — 解析由 `fs-sandbox` 与 `tool-fs` 执行的按会话 `SandboxExecutionPolicy`。
- [`@game-agent/subprocess`](../subprocess/subprocess/README.zh.md) — 为 `tool-fs-search` 执行内置 ripgrep 进程启动。
- [工作区包分组](../README.zh.md) — 仓库分组布局与边界规则。

<a id="dev-note"></a>
## 开发备注

无。
