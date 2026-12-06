---
description: "在 Web 设置中配置 NPC 预设，并在下达第一条指令前选择预设。"
kind: "package-reference"
---

# @game-agent/client-ui-agent-presets

[English](README.md) | 中文

## 概述

Web 设置中的 **NPC 预设**页面为单个 NPC 或一类 NPC 创建可复用配置。支持新建、编辑、复制和删除受管理的预设，以及配置目标、人设、语言、模型、权限、执行方式和可选的工具白名单。在新建 NPC 界面下达第一条指令前，可以在运行环境旁选择预设。运行中的 NPC 保留已加载的预设版本。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

<a id="use-this-package"></a>
## 使用本包

打开 **设置 → NPC 预设**，查看分别分组的内置和自定义预设单列列表。每行不使用独立卡片容器，将说明、默认状态、操作和工具展开入口组织在一起。默认预设通过勾选图标和文字标示，不使用填色徽章。使用底部的**新建 NPC 预设**入口。独立编写视图对基本信息和行为分组，将模型、权限和工具选项放在折叠区。取消会返回列表且不保存；保存失败时保留草稿。保存定义后，可以在新建 NPC 界面选择该预设，也可以点击**设为默认**。Web 组合包提供标准及 PTC 执行方式。

通过受管理 NPC 行的**管理**菜单编辑、复制或删除预设。编辑时保持 ID 不变。复制会打开已填好的草稿并建议一个独立的新 ID，不改变原预设或默认项。即使宿主目录无法读取，也会保留已保存的模型、权限和工具选项。配置版本发生变化时，必须重新打开编辑器后才能保存。删除需要确认；删除当前默认项时，确认区域会说明将接替它的可用预设。已有 NPC 和会话记录不会被删除。

点击预设的**查看可用工具**，从宿主读取该预设作用域内的工具能力。列表支持筛选、失败重试，并在每次展开时重新读取；显式留空允许清单时显示没有工具。实际调用仍受运行时权限和当前步骤的启用条件约束。

```yaml
- id: ui-agent-presets
  name: '@game-agent/client-ui-agent-presets'
```

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节</summary>

[浏览器入口](src/client/index.ts)读取 `agentPresets/list`、`agentPresets/tools`、`agentPresets/availableTools`、模型目录和权限目录。[编写表单](src/client/NpcPresetForm.tsx)使用打开时记录的配置版本，在 `agent-presets.npcPresets` 中新建或更新定义。滚动区域为完整焦点环保留空间，同时维持文本列对齐。表单控件共用常规控件圆角、36px 最小高度和 14px/22px 文字样式；标签保留 13px/20px 的辅助层级。删除时替换 NPC 目录，而不是把嵌套键重置为继承值；新的默认项在同一次变更中提交。[新建界面的预设选择器](src/client/AgentPresetPicker.tsx)使用同一份宿主列表，将所选预设 ID 交给现有草稿导航。它组合 [UI 原语](../ui-primitives/README.zh.md#component-catalog)中的 `PickerTrigger` 与 `Menu`，和运行环境选择器保持一致。加载及应用预设期间锁定触发器；不可用选项保持禁用，列表加载失败提供重试，选择被拒时保留已记录预设并显示行内错误。

</details>

<a id="further-exploration"></a>
## 延伸阅读

- [Web 组合包](../../bundle/web-app/README.zh.md) — 随产品提供的浏览器和宿主配置。
- [Agent 预设注册表](../../preset/agent-preset-registry/README.zh.md) — 预设列表、会话组合与预设声明。
- [设置表单](../ui-settings/README.zh.md) — 浏览器设置读取与带版本检查的写入。

<a id="model-experience"></a>
## 模型体验

间接影响新会话使用的默认工具组合。

#### KV Cache 影响

页面保存适用于后续会话的偏好，正在运行的会话保留当前工具组合。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

可用的预设和可写的默认项由宿主配置提供。

- 修改默认项需要一个名为 `agent-presets` 的可写设置条目。
- 编辑和删除适用于 `agent-presets.npcPresets` 中的 NPC 定义。插件提供的 NPC 定义可以复制到该目录，但原声明和内置执行模式保持只读。
- 删除当前默认项时，必须有另一个可用预设接替它。
- 运行中的 NPC 在当前宿主生命周期内保留已加载版本；重启后恢复会话仍依赖届时可用的预设定义。
- 游戏账号分配和部署由游戏运行时及运营流程负责。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护工作上下文</summary>

无。

</details>
