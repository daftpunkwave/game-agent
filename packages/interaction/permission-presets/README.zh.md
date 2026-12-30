---
description: "将沙箱模式与审批策略组合为产品级统一预设的权限服务（ctx.permissionPresets）。"
kind: "package-reference"
---

# @game-agent/permission-presets

[English](README.md) | 中文

## 概述

`@game-agent/permission-presets` 提供 `ctx.permissionPresets` 服务（`PermissionPresetService`），将进程沙箱策略（`ctx.sandboxPolicy`）与用户审批策略（`ctx.approval`）封装成单一产品级预设选项（默认提供 `workspace-write` 与 `danger-full-access`）。该服务通过持久会话投影记录选择结果、保护保留预设名 `custom` 与 `auto`，并经 Typert（`./typert`、`./remote`）同步目录变更事件 `permission-presets/catalog-changed`。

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

当产品界面希望为用户提供统一的权限档位选择器（例如“工作区可写”与“完全放行”），而无需手动分别配置 `ctx.sandboxPolicy` 和 `ctx.approval` 旋钮时，选用 `@game-agent/permission-presets`。

### 最小配置

`@game-agent/permission-presets` 声明 `inject = ['shell', 'approval', 'sessions', 'agents', 'sessionProjections']`，在 [`src/index.ts`](src/index.ts) 中提供可配 `presets` 映射：

```yaml
- id: permission-presets
  name: '@game-agent/permission-presets'
  config: {}
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `presets` | `{ 'workspace-write': ..., 'danger-full-access': ... }` | 预设 ID 到沙箱/审批组合配置（`PresetSpec`）的映射表（`custom` 与 `auto` 为保留名） |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

当用户调用 `setPreset` 或 `set` 切换预设时，`PermissionPresetService` 写入选中的预设事件，并仅向值发生变化的底层沙箱与审批服务调用各自的标准 setter 写入新状态，避免重复维护执行逻辑。客户端通过 `./client` 与 `./types` 子路径读取与宿主同源的纯类型定义，不引入任何宿主运行时依赖。

创建 Agent 时，`setInitial` 可在宿主补齐权限状态前写入指定的预设、沙箱模式和审批策略。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `PermissionPresetService`（`ctx.permissionPresets`）、`Config` 与预设同步逻辑 |
| [`src/types.ts`](src/types.ts) | 纯类型 `PresetOption`、`PermissionCatalog`、`PermissionSelection` 与目录变更事件 |
| [`src/client.ts`](src/client.ts) | 专供客户端命名空间消费的 `./types` 重导出入口 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`interaction/`](../README.zh.md) — 交互与权限控制包组概览。
- [`@game-agent/user-approval`](../user-approval/README.zh.md) — 预设联动控制的底层审批策略服务。
- [`@game-agent/sandbox-policy`](../../sandbox/sandbox-policy/README.zh.md) — 预设联动控制的会话级沙箱策略服务。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响；切换权限预设会同步更新当前会话的沙箱与审批模式，相关约束随后由 `sandboxPolicy` 与 `approval` 生效；`@game-agent/permission-presets` 自身不插入额外提示词段。

#### KV Cache 影响

本包自身不生成系统提示词或工具模式定义，直到下层策略上下文实际发生改变前不会造成 KV Cache 失效。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

预设校验与策略联动要求完整挂载外围依赖：

- `presets` 表中禁止定义 `'custom'`（`CUSTOM_PRESET`），否则加载期校验会抛出异常（`'custom'` 与 `'auto'` 为保留状态标识）。
- 运行时必须同时组合 `shell`、`approval`、`sessions`、`agents` 与 `sessionProjections` 五项服务。
- 预设解析只接受配置表的自有键，因此继承来的属性名会在写入会话事件前被拒绝。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
