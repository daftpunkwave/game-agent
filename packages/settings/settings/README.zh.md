---
description: "将插件 Config schema 投影为实时易变表单（ctx.settings），提供密钥脱敏、乐观并发版本校验与 profile 补丁写入。"
kind: "package-reference"
---

# @game-agent/settings

[English](README.md) | 中文

## 概述

`@game-agent/settings` 将 `SettingsForms` 注册为 `ctx.settings`，把活跃插件的 `Config` schema 投影为实时可编辑表单，并通过 `ctx.configEditor` 持久化到 profile 补丁。运维界面与 BFF 控制器（`@game-agent/api-settings-controller`）调用 `describe({ redactSecrets: true })` 获取表单 schema、生效值、继承基础值、用户覆写值与脱敏密钥槽位，再提交受 `expectedRevision` 保护的 `update`、`replace` 或按路径修改的 `mutate` 请求。本服务同时依赖 `configEditor` 与 `profileContext`，在 `@game-agent/base` 中若缺失 `profileContext` 会自动禁用；且仅支持编辑标记了 `volatile` 的字段。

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

### 何时选用

当宿主或前端页面需要在不重启插件的前提下对当前 profile 的 `game-agent.patch.yml` 提供基于 schema 的实时配置表单（仅限 `volatile` 字段）时，应选用 `@game-agent/settings`。对于非易变启动配置或缺少 `profileContext` 的无状态运行环境，应直接采用 YAML 叠层（`--patch`）或 `@game-agent/config-editor`。

### 最小配置

`@game-agent/base` 已在 `id: settings` 下默认挂载本包（通过 `disabled: !!js "!ctx.get('profileContext')"` 门控）。当 `configEditor` 与 `profileContext` 就绪后，可直接挂载 `SettingsForms`；本插件自身不接受 `Config` 配置项（见 `src/index.ts`）：

```ts
import SettingsForms from '@game-agent/settings'

ctx.plugin(SettingsForms)

const forms = ctx.settings.describe({ redactSecrets: true })
await ctx.settings.mutate('llm-messages', [{ op: 'set', path: ['model'], value: 'gpt-4o' }], forms[0]?.revision)
```

各插件实例还可通过 `ctx.settings.configure({ auto: false })` 隐藏或恢复自动生成的配置页面，并将返回的释放函数注册为 `ctx.effect`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

`SettingsForms`（`static inject = ['configEditor', 'profileContext']`）遍历 `configEditor.configuration()` 中拥有 `@game-agent/schema` `Config` 的活跃 fiber，通过 `volatileForm`（`src/schema.ts`）筛选出易变字段子树、追踪各条目修订版本号，并在配置内容、schema 或 `configure()` 页面策略变化时触发 `'settings/document-updated'` 事件。调用 `describe({ redactSecrets: true })` 时，`redactSecrets`（`src/redact.ts`）会从 `value`、`base` 与 `user` 中剥离 `role('secret')` 字段并记录 `{ path, set }` 槽位列表，使远端调用方能通过 `mutate` 的 `SettingsPathOp`（`set` / `unset`）修改单个字段而不会抹除未下发的密钥。所有写入均经 `cloneJsonShaped` 校验 JSON 结构、拒绝非易变路径、在 `configEditor.edit(...)` 内部校验 `expectedRevision`（不匹配时抛出带 `code = 'SETTINGS_CONFLICT'` 的 `SettingsConflictError`），并在合并前剥离易变子树以保留其余普通字段。在 `loader.await()` 完成后，`importLegacyDocument()` 会将 `$GAME_AGENT_HOME/settings.yaml` 重命名为 `settings.yaml.imported` 并导入各配置段（自动映射 `ui-developer-tools`、`ui-onboarding` 与 `shell`）。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SettingsForms`（`ctx.settings`）、`SettingsConflictError`、`describe`/`update`/`replace`/`mutate` 与旧版 `settings.yaml` 迁移 |
| [`src/schema.ts`](src/schema.ts) | `plainConfig`、`volatileForm`、`projectForm` 与 `isVolatilePath` 投影辅助函数 |
| [`src/redact.ts`](src/redact.ts) | `redactSecrets`、`RedactedSecret` 与 `RedactedValue`，负责脱敏 `role('secret')` 字段 |
| [`src/types.ts`](src/types.ts) | 客户端安全线类型（`SettingsNamespace`、`SettingsNamespaceView`、`SettingsPathOpView`、`SettingsDescribeValue`）与 `'settings/document-updated'` 事件 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`packages/settings/`](../README.zh.md) — 分组概览与适用场景。
- [`@game-agent/config-editor`](../../boot/config-editor/README.zh.md) — `SettingsForms` 注入的底层补丁文件编辑器。
- [`@game-agent/api-settings-controller`](../../api/settings-controller/README.zh.md) — 通过 RPC 暴露 `ctx.settings` 的 Typert Remote BFF 控制器。
- [`@game-agent/schema`](../../kernel/schema/README.zh.md) — `volatile()` 与 `role('secret')` schema 标记。

-----

<a id="model-experience"></a>
## 模型体验

间接影响：通过在不重启进程的情况下实时更新模型路由、人格设定或工具插件的 `Volatile` `Config`（如 `@game-agent/agent-default-model`、`@game-agent/llm-messages-api-key`、`@game-agent/system-prompt`）影响后续模型行为；本包自身不注入提示词或工具。

#### KV Cache 影响

本包对 KV Cache 无直接影响；但在运行时修改易变的系统提示词或模型选择配置后，后续轮次的提示词前缀或模型路由会随之改变。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了实时表单筛选、密钥脱敏与乐观并发控制约束。

- **仅支持易变字段**：`volatileForm` 仅投影标记了 `.volatile()` 的 schema 分支；未声明 `.volatile()` 的插件或字段无法通过 `SettingsForms` 编辑，强行写入会抛出错误。
- **强依赖 `configEditor` 与 `profileContext`**：缺少 `profileContext` 的启动模式无法激活 `SettingsForms`；`@game-agent/base` 会在 `profileContext` 缺失时自动禁用 `settings` 行。
- **写入负载必须兼容纯 JSON**：`cloneJsonShaped` 在合并到 YAML 补丁前会拒绝非普通对象、数组中的 `undefined`、循环引用与非有限数值（`NaN`、`Infinity`）。
- **版本冲突抛出 `SETTINGS_CONFLICT`**：发生并发修改或版本号过期时会抛出 `SettingsConflictError`（`SETTINGS_CONFLICT`），调用方必须重新调用 `describe()` 获取最新修订号后重试。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
