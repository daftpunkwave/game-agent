---
description: "通过原子文件锁与 Loader 热重载协调机制，将 profile 级插件配置修改持久化写入 game-agent.patch.yml。"
kind: "package-reference"
---

# @game-agent/config-editor

[English](README.md) | 中文

## 概述

`@game-agent/config-editor` 提供 `ctx.configEditor` 服务（`ConfigEditor`），用于安全检查与持久化当前活跃 profile 中 `game-agent.patch.yml` 的插件配置覆盖。该服务可列出由加载器管理的条目（`entries()`）、区分底层 bundle 默认值与用户覆盖配置（`configuration()`），并在文件锁保护下执行原子写入与 Loader 对账更新。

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

当设置控制器或宿主界面需要将用户的配置变更写回 `$GAME_AGENT_HOME/profiles/<name>/game-agent.patch.yml`，并在不破坏 YAML 注释及 bundle 继承层次的前提下协调运行中的插件树时，选用 `@game-agent/config-editor`。

### 最小配置

`@game-agent/config-editor` 默认导出 `ConfigEditor`（`ctx.configEditor`），声明 `inject = ['loader', 'profileContext']`，且无需插件配置字段（`config: {}`）：

```ts
import ConfigEditor from '@game-agent/config-editor'

ctx.plugin(ConfigEditor)
const rows = ctx.configEditor.configuration()
```

完整接口定义与补丁更新方法见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`ConfigEditor` 扫描直属根 `include` fiber 且 ID 唯一的活跃条目，并调用 `@game-agent/app-boot` 组合底层 bundle 补丁以分离展示 `inherited` 与 `override` 配置快照。持久化时通过 `@game-agent/atomic-write` 加锁，使用保留自定义 `!!js` 标签（`tag:yaml.org,2002:js`）的 YAML AST 更新补丁文件，并以原子写入配合 `@game-agent/app-boot` / `@game-agent/hmr` 完成重载协调。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 实现 `ConfigEditor`（`ctx.configEditor`）、继承差异计算与加锁 YAML 持久化 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`boot/`](../README.zh.md) — profile 启动、命令行交接与重载服务包组概览。
- [`@game-agent/app-boot`](../app-boot/README.zh.md) — 提供 `loadProfileDirectory`、`composeEntries` 与 `reconcileProfilePatches`。
- [`@game-agent/atomic-write`](../../util/atomic-write/README.zh.md) — 跨进程文件锁与原子写入工具。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/config-editor` 仅读写宿主 profile YAML 补丁文件，不会向模型注入提示词或工具。

#### KV Cache 影响

本包不修改模型消息历史或工具目录，对 KV Cache 复用无影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

当前补丁编辑逻辑假定根 profile 所有权与唯一条目 ID：

- 仅允许编辑直接挂载在根 `include` fiber 下且 ID 唯一的条目；嵌套的 `$include` 子配置树各自独立持有其配置。
- 依赖 `ctx.profileContext`（即 `game-agent --profile ...` 启动环境），在非 profile 模式宿主中无法启用。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
