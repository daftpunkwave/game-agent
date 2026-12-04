---
description: "client 包分组：宿主与客户端 RPC 连接、终端接入客户端、Web 启动壳、同步配置、存储、文件上传及浏览器 UI 插件。"
kind: "package-group"
---

# `client/` — 客户端连接、存储、上传与浏览器界面

[English](README.md) | 中文

## 概述

`client` 分组为 **game-agent** 提供客户端连接通道与浏览器用户界面。核心包提供带鉴权的 `/api` RPC 桥接与重连载体（`connection`）、流式文件上传（`file-upload`）、同步配置类型（`config`）、可观察存储（`store`）以及终端接入客户端（`attach`）。浏览器运行时与 `ui-*` 包提供 Web 启动壳（`web`）、运行时模块系统（`modules`）、本地化（`locale`）、插槽组合（`ui-slots`、`ui-renderer`）、布局、会话、对话、聊天、工具、轨迹、设置与工作区面板。

## 目录

- [包列表](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包列表

`packages/client/` 下包含五十九个直属包。浏览器代码运行在 `gameAgent.client.platform: "web"` 下（通过 `./client` 懒加载或静态打包进 `apps/web`）；Node 宿主客户端包（`"node"`，例如 [`attach/`](attach/README.zh.md)）通过 `bin` 提供命令，宿主代码仅以子进程运行而不直接导入（见 [`packages/AGENTS.md`](../AGENTS.md) 与 `pnpm check:boundaries`）。

### 连接、运行时与核心客户端服务

| 包目录 | 职责 |
|---|---|
| [`attach/`](attach/README.zh.md) | Node 终端客户端（`game-agent-attach`）：跟随会话、发送提示词、回答审批与提问 |
| [`config/`](config/README.zh.md) | 宿主与客户端之间同步的插件配置类型（`ctx.config`、`SyncedConfig`） |
| [`connection/`](connection/README.zh.md) | `/api` 鉴权 RPC 桥接（`ctx.connection`）、`Peer` 准入、可信来源校验与客户端重连载体 |
| [`file-upload/`](file-upload/README.zh.md) | 流式二进制/图片上传路由（`ctx.fileUploads`）与提示词附件回执 |
| [`hmr/`](hmr/README.zh.md) | Web 客户端插件的实时依赖图同步与开发包热重载 |
| [`locale/`](locale/README.zh.md) | 本地化服务（`ctx.locale`）、语言偏好、回退机制与强类型词典 |
| [`modules/`](modules/README.zh.md) | 客户端模块系统：宿主组合引导图并托管 `/plugins/<id>/client.js` 插件包 |
| [`resources/`](resources/README.zh.md) | 按协议注册的客户端资源提供方与 `useResource` Hook |
| [`script-realm/`](script-realm/README.zh.md) | 可选脚本环境提供方注册表服务（`ctx.scriptRealms`） |
| [`script-realm-iframe/`](script-realm-iframe/README.zh.md) | 注册到 `ctx.scriptRealms` 的同源 iframe 脚本环境提供方 |
| [`shortcuts/`](shortcuts/README.zh.md) | 设备本地键盘快捷键注册表（`ctx.shortcuts`） |
| [`store/`](store/README.zh.md) | 无 React 依赖的可观察快照与 Zustand/Immer 存储库（`createSnapshotStore`、`defineStore`） |
| [`web/`](web/README.zh.md) | 框架无关的两阶段 Web 启动壳（`AppWebEntry`）与共享模块表 |

### 浏览器 UI 基础设施与外壳

| 包目录 | 职责 |
|---|---|
| [`ui-context-menu/`](ui-context-menu/README.zh.md) | 与 React 组件解耦的右键上下文菜单注册表（`ctx.contextMenus`） |
| [`ui-dockkit/`](ui-dockkit/README.zh.md) | 无 React 依赖的拆分树停靠布局套件，支持可逆操作与历史记录 |
| [`ui-file-drag/`](ui-file-drag/README.zh.md) | 应用级文件拖拽服务（`ctx.fileDrag`）与本地化拖拽失败反馈 |
| [`ui-input-trigger/`](ui-input-trigger/README.zh.md) | 基于光标位置的 `/` 与 `@` 输入触发管线及分组候选菜单 |
| [`ui-layout/`](ui-layout/README.zh.md) | 三栏 `AppFrame` 壳布局、面板几何服务与主题呈现 |
| [`ui-primitives/`](ui-primitives/README.zh.md) | 共享 React UI 原语、图标、Markdown/数学公式渲染及终端/读取/差异/检索/网页卡片 |
| [`ui-renderer/`](ui-renderer/README.zh.md) | `SlotRegistry` 与组件工厂的 React 绑定以及组合后的 Web 应用根组件 |
| [`ui-secret-mask/`](ui-secret-mask/README.zh.md) | 用户已发送文本中已识别凭据的客户端脱敏显示与单值明文切换 |
| [`ui-slots/`](ui-slots/README.zh.md) | 纯插槽注册表、组件工厂、派生属性类型与渲染器安装契约 |
| [`ui-theme/`](ui-theme/README.zh.md) | 主题、字号与字体运行时（`ctx.theme`）、`--ui-*` CSS 令牌及通用设置项 |

### 浏览器 UI 领域插件

| 包目录 | 职责 |
|---|---|
| [`ui-action-cards/`](ui-action-cards/README.zh.md) | 完成回复下的动作卡片框架、已注册类型的内容与用户操作 |
| [`ui-agent-presets/`](ui-agent-presets/README.zh.md) | Agent 预设列表与新会话的默认工具组合 |
| [`ui-approval/`](ui-approval/README.zh.md) | 浏览器审批界面，通过作用域交互路径回答宿主权限请求 |
| [`ui-attachment/`](ui-attachment/README.zh.md) | 输入栏、消息与轨迹中的附件展示 |
| [`ui-chat/`](ui-chat/README.zh.md) | 浏览器 Chat 目标视图，渲染会话节点、历史图片、动作与滚动状态 |
| [`ui-commands/`](ui-commands/README.zh.md) | 客户端 `/` 命令源、按会话命令目录及弹窗/动作注册接口 |
| [`ui-conversation/`](ui-conversation/README.zh.md) | 目标无关的对话装配层、事件/视图注册表、按会话绑定与输入栏插槽 |
| [`ui-deliverables/`](ui-deliverables/README.zh.md) | 文件变更比较、交付卡片、文件引用及经过认证的原生打开操作 |
| [`ui-file-actions/`](ui-file-actions/README.zh.md) | 原始文件保存与图片剪贴板操作 |
| [`ui-goal/`](ui-goal/README.zh.md) | 输入栏上方展示当前目标的条带，支持编辑、暂停、恢复与清除 |
| [`ui-jobs/`](ui-jobs/README.zh.md) | 后台任务列表与按需加载的流式记录面板 |
| [`ui-message-feedback/`](ui-message-feedback/README.zh.md) | 助手消息评分与共用反馈对话框 |
| [`ui-model-selection/`](ui-model-selection/README.zh.md) | 输入栏和命令中基于共享宿主目录的模型选择 |
| [`ui-permission-presets/`](ui-permission-presets/README.zh.md) | 新会话的默认权限与当前会话的权限选择器 |
| [`ui-reference/`](ui-reference/README.zh.md) | Web 输入框 `@file` 与 `@session` 引用源及行内引用标签 |
| [`ui-schedule/`](ui-schedule/README.zh.md) | 宿主任务管理页与会话提醒目录 |
| [`ui-session/`](ui-session/README.zh.md) | 面向 Session 控制器列表与会话上下文的 React 及插槽适配器（`ctx.uiSession`） |
| [`ui-session-panel/`](ui-session-panel/README.zh.md) | 会话标题栏与由已注册分区组成的浮动面板 |
| [`ui-session-status/`](ui-session-status/README.zh.md) | 客户端会话状态表与 `useSessionStatus` Hook，追踪运行态与未读提醒 |
| [`ui-settings/`](ui-settings/README.zh.md) | 设置领域基础插件，提供共享配置表单、模式服务与插槽契约 |
| [`ui-settings-agent-loop/`](ui-settings-agent-loop/README.zh.md) | 插件分区中的智能体循环并行工具调用上限 |
| [`ui-settings-general/`](ui-settings-general/README.zh.md) | 通用与插件分区、设置外壳和版本化欢迎须知 |
| [`ui-settings-models/`](ui-settings-models/README.zh.md) | 基于设置与凭据的模型提供方配置和首次使用引导 |
| [`ui-settings-shell/`](ui-settings-shell/README.zh.md) | 插件分区中的 Shell 超时与各输出流上限 |
| [`ui-settings-subagent/`](ui-settings-subagent/README.zh.md) | 插件分区中的子智能体深度、并行容量和可选模型 |
| [`ui-shortcuts/`](ui-shortcuts/README.zh.md) | 快捷键参考、录制与设备本地偏好编辑 |
| [`ui-sidebar/`](ui-sidebar/README.zh.md) | 左侧边栏外壳，包含品牌栏、新建会话按钮、折叠控制与设置入口 |
| [`ui-sidebar-documentpreview/`](ui-sidebar-documentpreview/README.zh.md) | 限定在工作区内的文本、Markdown、代码与图片预览标签 |
| [`ui-sidebar-files/`](ui-sidebar-files/README.zh.md) | 懒加载工作区目录树与文件标签页路由 |
| [`ui-sidebar-right/`](ui-sidebar-right/README.zh.md) | 按会话隔离的右侧停靠栏（`ctx.sidebarRight`、`ctx.sidebarRightTabs`） |
| [`ui-sidebar-terminal/`](ui-sidebar-terminal/README.zh.md) | 右侧边栏中的交互式宿主 Shell 标签页 |
| [`ui-skill/`](ui-skill/README.zh.md) | Web `/skill` 引用源与 skill 工具调用卡片 |
| [`ui-subagent/`](ui-subagent/README.zh.md) | 子智能体会话目录、继续执行路由与引用源 |
| [`ui-tool/`](ui-tool/README.zh.md) | 工具调用树组合视图、按工具键控的视图插槽及内置原子工具卡片 |
| [`ui-trajectory/`](ui-trajectory/README.zh.md) | 注册进对话视图环的按轮次轨迹账本与计时概览视图 |
| [`ui-user-questions/`](ui-user-questions/README.zh.md) | Web `ask_user_question` 与计划审查审批卡片，支持限时等待与草稿状态 |
| [`ui-workflow-run/`](ui-workflow-run/README.zh.md) | 持久化工作流执行会话节点与嵌套成员展开 |
| [`ui-workspace/`](ui-workspace/README.zh.md) | 共享工作区浏览器与目录选择器，支持分组或平铺会话列表 |

<a id="related-documentation"></a>
## 相关文档

- [`packages/`](../README.zh.md) — 工作区包索引与分层规则。
- [`host/`](../host/README.zh.md) — 底层 HTTP Web 服务与令牌认证插件组。
- [`api/`](../api/README.zh.md) — 运行在客户端连接之上的 Typert 远程网关与领域控制器。
- [API、SDK 与引导子系统](../../docs/subsystems/api-and-sdk.zh.md) — 宿主、网关与客户端传输架构总览。

<a id="dev-note"></a>
## 开发备注

无。
