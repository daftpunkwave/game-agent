---
description: "可选的浏览器检查器，用于查看 Session 原始事件日志及实时 Chat 分组和节点；Host 入口仅供发现插件。"
kind: "package-reference"
---

# @game-agent/experimental-session-inspector

[English](README.md) | 中文

## 概述

`@game-agent/experimental-session-inspector` 为浏览器右侧边栏添加可选的“会话日志”标签页。它展示原始 Session 事件、无损的 assistant 流式子记录，以及从同一 Session 组装的实时 Chat 分组和节点。虚拟化表格支持确认后生效的类型筛选、可展开的对象详情，以及表格行与对应可见 Chat 内容之间的导航。Host 入口仍为空；浏览器插件读取现有 Session 和 Conversation 服务，不添加模型工具或提示词。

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

### 启用可选 overlay

默认 Web 组成不挂载本包。使用包名补丁前，应将其安装为当前 profile 可解析的依赖；仅构建工作区不会把它加入发布的 CLI 依赖图。构建 Web 前端和浏览器插件产物后，将以下补丁列表保存为 `inspector.patch.yml`，再传给 `web` profile：

```yaml
- id: session-inspector
  name: '@game-agent/experimental-session-inspector'
```

```sh
pnpm game-agent --profile web --patch ./inspector.patch.yml --no-open
```

打开 Host 输出的访问地址，选择一个 Session，再从右侧边栏引导页打开“会话日志”标签页。移除 overlay 会移除该标签页。插件不接受配置；[`src/index.ts`](src/index.ts) 仍是仅供发现的 Host 入口，[`src/client/index.ts`](src/client/index.ts) 负责浏览器注册。

### 必需服务与当前依赖

浏览器需要 `slots`、`locale`、`sessions`、`uiSession`、`uiConversation` 和 `sidebarRightTabs`。现有 Web 组成提供这些服务。检查实时 Chat 节点还需要 Chat 视图的定义和 DOM 标记；本插件不实现另一套 Chat 组装器。

| 依赖 | 当前职责 |
|---|---|
| `@game-agent/client-store` | 可观测的表格顺序和各行数据 |
| `@game-agent/client-ui-primitives` | Tooltip 与菜单界面 |
| `@game-agent/llm` | 无损的 assistant 流式记录展开 |
| `@tanstack/react-virtual`（`^3.14.10`） | 表格虚拟化 |
| `react`、`react-dom`（`^18.2.0`） | 浏览器渲染、portal 与同步定位 |
| `@game-agent/kernel` | 共享插件身份和可释放的副作用 |

Session、Chat、Conversation、locale、侧边栏、renderer 和 slot 契约均通过已声明的入口导入。测试使用 `@game-agent/client-test-runtime` 和 `@testing-library/react`（`^16.3.3`）；它们是开发依赖，不是额外的产品插件。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

浏览器注册 `session-inspector-log` 标签类型和 `sidebar.right.pane.tab` 正文。以现有 `SessionBinding` 为键的缓存隔离各 Session 的 Chat 与原始日志模型。模型只在被观察时订阅；插件释放会移除标签页、slot 贡献、词典和当前 Chat 拾取器。

原始日志模型在实时 assistant 尝试成为持久记录时保留事件身份，并将流式记录展开为子行。Chat 模型读取当前 target 的节点顺序和分组成员。两个模型都不虚构缺失记录。行更新时，表格保留层级和滚动锚点；筛选在确认后生效，而不是每次按键都应用。可选的外围星号通过线性扫描裁剪，任意长度片段内部的字面星号保持不变。即使分页 Promise 正常结束，Session 发布的历史读取错误也会显示；重试控件保留已加载的行，并由用户明确重新请求。对象详情和原始 JSON 是选中行的两种呈现方式。拾取或定位 Chat 内容使用当前挂载 Session 的 DOM，展开相关折叠，并在操作结束时取消高亮资源。

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 空的 Host `apply()` |
| [`src/client/index.ts`](src/client/index.ts) | 浏览器词典和插件服务要求 |
| [`src/client/views/index.ts`](src/client/views/index.ts) | 绑定 Session 的标签注册和导航操作 |
| [`src/client/views/InspectorTable.tsx`](src/client/views/InspectorTable.tsx) | 虚拟化行、确认式筛选、层级和详情 |
| [`src/client/views/session-log/model.ts`](src/client/views/session-log/model.ts) | 增量原始事件和 assistant 流式子记录 |
| [`src/client/views/chat-node/model.ts`](src/client/views/chat-node/model.ts) | 实时 Chat 分组和节点数据源 |
| [`src/client/views/inspector.module.css`](src/client/views/inspector.module.css) | 检查器布局和高亮样式 |
| [`package.json`](package.json) | Host、浏览器导出和模块注入 |

`./client` 在 source 条件下解析到 `src/client/index.ts`，类型解析到 `lib/client-face/client/index.d.ts`，运行时解析到模块加载器产物 `lib/client.js`。[`tsdown.config.ts`](tsdown.config.ts) 使用共享 Client 打包预设；Host 仍使用普通 TypeScript 编译器产物。本包包含 26 个 Client spec 文件和两个 Client 夹具。

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`@game-agent/api-session-controller`](../../api/session-controller/README.zh.md) — 共享 Session 事件窗口和旧页加载。
- [`@game-agent/client-ui-chat`](../../client/ui-chat/README.zh.md) — 被检查的 Chat target 和 DOM 界面。
- [`@game-agent/client-ui-conversation`](../../client/ui-conversation/README.zh.md) — 与 target 无关的 Conversation 绑定和分组。
- [`@game-agent/client-ui-sidebar-right`](../../client/ui-sidebar-right/README.zh.md) — 标签注册及绑定 Session 的导航。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 Host 入口为空，浏览器只读取现有 Session 和 Conversation 状态。

#### KV Cache 影响

无；本包不添加工具、提示词分节或 Session 事件。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

- **浏览器功能须主动启用**：headless 和默认 Web profile 不启用检查器；overlay 渲染前必须已有浏览器产物。
- **只检查已加载窗口**：表格行覆盖客户端当前可用的 Session 窗口。更早数据通过共享 Session 分页加载，不会从格式化文本重建不可用的行。
- **Chat 导航要求匹配的 Session 可见**：拾取器和高亮使用主 Chat DOM 及现有节点身份，不操作隐藏或无关 Session。
- **不增加访问或脱敏层**：详情展示已授权 Session 客户端本来可见的数据；检查器不提供独立的只读角色。
- **Host 仍无行为**：Host 入口没有可测试行为；恢复的测试覆盖浏览器模型、界面、筛选、滚动和释放。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
