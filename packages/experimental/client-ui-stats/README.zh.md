---
description: "可选的浏览器统计视图，展示每轮和每步的上下文、计时、缓存、工具成本及已记录事件标记。"
kind: "package-reference"
---

# @game-agent/experimental-client-ui-stats

[English](README.md) | 中文

## 概述

`@game-agent/experimental-client-ui-stats` 在 Chat 和 Trajectory 旁添加可选的“统计”对话视图。轮次行可展开为步骤，展示输入与输出 token、缓存复用、首 token 延迟、模型与工具用时、输出速度和耗时分段条。视图通过共享 Session 分页加载旧历史，并可展示已记录的压缩、重试、审批及上下文变更标记。它读取现有 Session 事件、投影和提示词图片；Host 入口为空，不添加模型工具或提示词。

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

默认 Web 组成不挂载统计视图。使用包名补丁前，应将其安装为当前 profile 可解析的依赖；仅构建工作区不会把它加入发布的 CLI 依赖图。构建 Web 前端和浏览器插件产物后，将以下补丁列表保存为 `stats.patch.yml`，再带上它启动 `web` profile：

```yaml
- id: ui-stats
  name: '@game-agent/experimental-client-ui-stats'
```

```sh
pnpm game-agent --profile web --patch ./stats.patch.yml --no-open
```

打开 Host 输出的访问地址，选择一个 Session，再从对话视图选择器选择“统计”。移除 overlay 会移除该视图。插件没有配置字段。浏览器需要 `slots`、`sessions`、`uiConversation` 和 `locale`，现有 Web 组成已提供这些服务。

### 当前依赖

| 依赖 | 当前职责 |
|---|---|
| `@game-agent/client-ui-primitives` | 表格控件、悬停预览、Markdown 和共享图片查看器 |
| `@game-agent/llm` | 消息正文和首 token 计时契约及折叠 |
| `react`（`^18.2.0`） | 浏览器渲染和视图状态 |
| `@game-agent/kernel` | 共享插件身份和可释放的注册 |
| Session、Conversation、压缩、重试、审批、stats、token-meter 和 PTC 工作区契约 | 通过已声明入口进行仅类型的事件与投影集成 |
| `@game-agent/client-test-runtime`、`@testing-library/react`（`^16.1.0`）、`react-dom`（`^18.2.0`） | 仅开发使用的源码测试和浏览器夹具 |

本包不依赖 agent-team 实现。两个已记录团队消息夹具使用测试内的 `MessageSourceMap` 声明；识别已记录的触发来源标签并不实现团队消息功能。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

六个 Conversation Definition 生成 `stats` target：步骤指标、唤醒提示词、轮次结束标记、Code-Mode 根调用上下文、压缩事务和非步骤事件。轮次与步骤坐标来自组装器的匹配位置，因此分页和并发 Session 不共享可变的归属状态。视图 target 构建器将已发布节点折叠为有序轮次。插件按现有 `SessionBinding` 缓存数据源和进行中的旧页请求；每次挂载的视图拥有自己的取消信号，因此重新打开同一缓存绑定后仍可分页。卸载只取消该视图的等待和 UI 回调，不取消已发送的共享分页。即使分页 Promise 正常结束，Session 历史错误也会在判断实时快照增长前呈现为可重试失败；插件释放时移除注册。

页脚控制全会话合计、可选事件行、上下文增量和轮次上下文口径。“最近”使用轮次最后一个有测量值的步骤；“累计”汇总其有测量值的各步。当 `sessionStats` 和 `tokenUsage` 投影都存在时，合计覆盖整个 Session；否则覆盖已加载窗口。事件行与压缩行不计入步骤合计。工具数字列保留时长之和，而分段条使用配对区间的非重叠并集。Code-Mode dispatch 完整的次数、错误、输出尺寸与合并时间区间和十二条详情上限分别保存，展示截断不截断统计事实。持久化提示词图片通过 `uiConversation.imageUrl` 加载，其 URL 由现有 Session 缓存管理。

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 空的、仅供发现的 Host 入口 |
| [`src/client/index.ts`](src/client/index.ts) | 词典、视图注册、共享分页和图片加载 |
| [`src/client/stats-definition.ts`](src/client/stats-definition.ts) | 六个事件 Definition 及发布 |
| [`src/client/stats-fold.ts`](src/client/stats-fold.ts) | 步骤折叠、工具配对和有界详情载荷 |
| [`src/client/stats-aggregate.ts`](src/client/stats-aggregate.ts) | 轮次汇总和根调用归属 |
| [`src/client/stats-compaction.ts`](src/client/stats-compaction.ts) | 压缩事务行 |
| [`src/client/stats-event.ts`](src/client/stats-event.ts) | 非步骤事件指标 |
| [`src/client/stats-totals.ts`](src/client/stats-totals.ts) | 全会话投影合计 |
| [`src/client/stats-snapshot-builder.ts`](src/client/stats-snapshot-builder.ts) | 增量视图快照 |
| [`src/client/StatsView.tsx`](src/client/StatsView.tsx) | 滚动区、旧页状态和页脚 |
| [`src/client/StatsTable.tsx`](src/client/StatsTable.tsx) | 轮次、步骤、事件、工具、回答和图片呈现 |
| [`src/client/stats.module.css`](src/client/stats.module.css) | 统计布局和样式 |

`./client` 在 source 条件下导出 `src/client/index.ts`，类型导出为 `lib/client-face/client/index.d.ts`，浏览器模块加载器入口为 `lib/client.js`。[`tsdown.config.ts`](tsdown.config.ts) 使用共享 Client 打包预设；Host 入口仍是普通编译器产物。五个 Client spec 文件覆盖折叠、汇总、格式化、投影、分页、失败状态和渲染交互。

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`@game-agent/client-ui-conversation`](../../client/ui-conversation/README.zh.md) — 视图 target 和事件 Definition。
- [`@game-agent/client-ui-trajectory`](../../client/ui-trajectory/README.zh.md) — 互补的原始事件明细。
- [`@game-agent/session-stats`](../../session/session-stats/README.zh.md) — 全会话计时和步骤投影。
- [`@game-agent/token-meter`](../../llm/token-meter/README.zh.md) — 全会话 token 用量。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 Host 入口为空，浏览器只读取和呈现现有 Session 状态。

#### KV Cache 影响

无；本包不构造模型请求，也不修改提示词。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

- **浏览器功能须主动启用**：默认 Web 和 headless profile 不启用统计视图；overlay 需要浏览器产物。
- **缺失测量保持未知**：窗口从步骤中途开始时无法恢复依赖开始时间的计时。内部调度缺少已记录的开始事件时，也不会虚构其耗时。
- **旧页请求与其他 Session 视图共享**：结果为 `grew`、`exhausted` 或 `retry`。其他视图持有进行中分页时仍可重试，已取消视图不会在 Session 打开后发起新读取。
- **没有全会话 wall 投影**：全会话总用时以模型用时加工具时长之和替代；工具重叠时，该和可能超过实际 wall 时间。缺少投影时使用带标签的窗口合计。
- **详情有界**：每步最多列出 12 个调用，每个调用最多保留 16,000 个结果字符，每步最多保留 48,000 个结果字符，编辑文本与原始参数另有上限。初始步骤列表最多显示 24 个步骤，再通过“显示全部”控件展开。
- **只识别已记录触发**：团队与自动化标签描述现有消息；本包不创建团队、自动化或消息功能。
- **源码测试不等于浏览器认证**：本包包含五个源码 spec 文件，不包含录制会话或已部署 Web 的端到端场景。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
