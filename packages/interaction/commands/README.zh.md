---
description: "支持作用域隔离的人类斜杠命令注册表（ctx.commands），内置命令词元解析与远程执行通道。"
kind: "package-reference"
---

# @game-agent/commands

[English](README.md) | 中文

## 概述

`@game-agent/commands` 提供 `CommandRuntime`（`ctx.commands`），用于插件注册与执行交互式人类斜杠命令（如 `/compact`、`/goal`、`/feedback`）。它基于 `@game-agent/scope` 支持全局与单 agent 作用域注册，提供上传文件回执解析器（`registerFileReceiptResolver`）、内置命令映射（`./builtin`）以及 Typert 远程调用入口（`./typert`、`./remote`）。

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

当用户界面或命令插件（如 `command-compact`、`command-goal`、`command-feedback`）需要注册与触发斜杠命令时，选用 `@game-agent/commands`。面向模型调用的工具应改用 `@game-agent/tools`。

### 最小配置

`@game-agent/commands` 导出 `CommandRuntime`（`name = 'commands'`、`inject = []`），无需配置字段（`config: {}`）：

```ts
import CommandRuntime from '@game-agent/commands'

ctx.plugin(CommandRuntime)
```

`register`、`list`、`find`、`execute` 与 `parseCommand` 定义见 [`src/index.ts`](src/index.ts)，内置命令词元解析见 [`src/builtin.ts`](src/builtin.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

命令定义存储在与 `ctx.effect` 绑定的作用域层中，确保按 agent 覆盖注册与插件卸载清理均自动完成，并在每次提交变更时发出无载荷的 `commands/change` 通知。将 `./types` 与 `./builtin` 拆分为纯客户端安全模块，使得前端无需引入宿主执行代码即可渲染与校验命令补全。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `CommandRuntime`（`ctx.commands`）、`parseCommand`、作用域注册与执行逻辑 |
| [`src/builtin.ts`](src/builtin.ts) | `BuiltinCommandName`、`builtinCommandTokens` 与 `resolveCommand`（`./builtin`） |
| [`src/types.ts`](src/types.ts) | 传输安全的 `CommandDescriptor`、`CommandResult` 与 `commands/change` 事件声明 |
| [`src/brand.ts`](src/brand.ts) | `CommandDefinitionId` 与 `CommandId` 品牌化构造器 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`interaction/`](../README.zh.md) — 交互与审批能力包组概览。
- [`@game-agent/scope`](../../core/scope/README.zh.md) — 命令注册层依赖的作用域隔离原语。
- [`@game-agent/command-goal`](../../goal/command-goal/README.zh.md) — 基于 `ctx.commands` 注册命令的具体实现示例。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/commands` 仅面向人工触发斜杠命令分发，不向模型暴露工具定义或系统提示词段落。

#### KV Cache 影响

本包不注册任何模型可见工具 schema 或提示词，除特定命令自身主动追加消息外对 KV Cache 复用无影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

命令可用性与附件处理取决于组合挂载的其他插件：

- `list()` 仅反映当前已挂载插件注册的命令；`./builtin` 映射的内置词元不会自动加载对应插件。
- 随斜杠命令提交的文件回执需要宿主提前注册文件解析器（`registerFileReceiptResolver`）。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
