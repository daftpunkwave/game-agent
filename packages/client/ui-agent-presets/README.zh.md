---
description: "在 Web 设置中配置 NPC 预设，并在下达第一条指令前选择预设。"
kind: "package-reference"
---

# @game-agent/client-ui-agent-presets

[English](README.md) | 中文

## 概述

Web 设置中的 **NPC 预设**页面为单个 NPC 或一类 NPC 创建可复用配置。可以编辑目标、人设、语言、模型、权限、执行方式和可选的工具白名单。在新建 NPC 界面下达第一条指令前，可以在运行环境旁选择预设。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

<a id="use-this-package"></a>
## 使用本包

打开 **设置 → NPC 预设 → 新建 NPC 预设**。填写固定 ID、名称和目标。可以填写游戏标识、人设和语言，从宿主目录选择模型和权限预设，并限定可用工具。保存定义后，可以在新建 NPC 界面选择该预设，也可以点击**设为默认**。Web 组合包提供标准及 PTC 执行方式。

```yaml
- id: ui-agent-presets
  name: '@game-agent/client-ui-agent-presets'
```

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节</summary>

[浏览器入口](src/client/index.ts)读取 `agentPresets/list`、`agentPresets/tools`、模型目录和权限目录。[创建表单](src/client/NpcPresetForm.tsx)通过带版本检查的路径写入，把定义添加到 `agent-presets.npcPresets`。[新建界面的预设选择器](src/client/AgentPresetPicker.tsx)使用同一份宿主列表，将所选预设 ID 交给现有草稿导航。它组合 [UI 原语](../ui-primitives/README.zh.md#component-catalog)中的 `PickerTrigger` 与 `Menu`，和运行环境选择器保持一致。加载及应用预设期间锁定触发器；不可用选项保持禁用，列表加载失败提供重试，选择被拒时保留已记录预设并显示行内错误。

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
- 可视化表单用于创建新定义。已有声明可在宿主配置中管理。
- 游戏账号分配和部署由游戏运行时及运营流程负责。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护工作上下文</summary>

无。

</details>
