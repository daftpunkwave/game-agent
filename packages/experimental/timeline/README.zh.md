---
description: "可选的 Host 与浏览器 Timeline 插件及 bundle 层，提供持久化任务树、进度、定时报告、规划指引和由 Host 支撑的浏览器设置。"
kind: "package-bundle"
---

# @game-agent/timeline

[English](README.md) | 中文

## 概述

`@game-agent/timeline` 是一个 Host 插件，在长时间运行的会话中取代 todo 工具。agent（智能体）通过五个 `timeline_*` 工具以带权重的任务树做规划，每次变更都是一条持久化的会话记录。插件提供规划指引与轮次开始时的计划预览，在计划长时间未更新时提醒 agent，并通过独立的、不带工具的模型查询撰写定时报告。其 manifest（元数据清单）声明了一个 bundle 补丁，插入一行 `timeline-experimental`。可选的浏览器一半展示任务树、定时报告、进度条和由 Host 支撑的设置。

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

### 在 profile 中启用本 bundle

在 `gameAgent.profile.bundles` 中，把 `"@game-agent/timeline"` 放在一个已提供本插件所注入服务（`agents`、`sessions`、`sessionProjections`、`tools`、`llm`、`systemPrompt`）及会话持久化后端的 bundle 之后，例如 `"@game-agent/base"`。

```json
{
  "name": "game-agent-profile-timeline",
  "private": true,
  "dependencies": {},
  "gameAgent": {
    "profile": {
      "bundles": ["@game-agent/base", "@game-agent/timeline"]
    }
  }
}
```

### 启用可选浏览器 overlay

默认 Web 组成不挂载 Timeline，因为启用其 Host 插件会改变可用规划工具，并默认屏蔽 Todo。使用包名补丁前，应将其安装为当前 profile 可解析的依赖；仅构建工作区不会把它加入发布的 CLI 依赖图。构建 Web 前端和浏览器插件产物后，将以下补丁列表保存为 `timeline.patch.yml`，再加到 `web` profile：

```yaml
- id: timeline-experimental
  name: '@game-agent/timeline'
```

```sh
pnpm game-agent --profile web --patch ./timeline.patch.yml --no-open
```

打开 Host 输出的访问地址并选择一个 Session。Timeline 提供右侧边栏任务树与报告页、输入区进度条及 `timeline_tasks` 回执视图。报告历史是具有可访问名称、可由键盘聚焦的滚动区域，保留原生滚动与键盘缩放。仅当 Host 提供 `timeline-experimental` 配置 namespace 时，Plugins 中才出现其设置卡片；卡片提供单行摘要和完整设置页面。移除 overlay 会移除这些界面和 Host 规划行为。

### 浏览器服务与当前依赖

浏览器需要 `slots`、`locale`、`sidebarRightTabs`、`sidebarRight`、`configForms`、`connection` 和 `sessions`。现有 Web 组成提供这些服务。存在 `commandUi` 时，成功的 `/timeline` 命令会打开任务树侧边栏。

| 依赖 | 当前浏览器职责 |
|---|---|
| `@game-agent/client-store` | Session 视图状态、设置草稿和分钟时钟 |
| `@game-agent/client-ui-primitives` | 原有控件、Markdown、对话框、进度帮助及工具回执 |
| `react`（`^18.2.0`） | 浏览器渲染 |
| `d3-time`（`3.1.0`，ISC） | 报告时间轴的日历刻度 |
| `@types/d3-time`（`^3.0.4`）、`@testing-library/react`（`^16.1.0`）、`react-dom`（`^18.2.0`） | 仅开发使用的时间轴类型和 Client 源码测试 |
| Locale、renderer、Conversation、Session、设置、侧边栏、工具、命令及连接工作区契约 | 通过已声明入口进行仅类型的服务和 slot 集成 |

Host 依赖与行为保持不变。浏览器设置使用共享的 `@game-agent/client-ui-settings` 表单及当前 `plugins.item` slot，而非 plugin-manager 配置 slot。

### 包含的变更与能力

[`game-agent.patch.yml`](game-agent.patch.yml) 插入一行：

| 行 | 职责 | 详情 |
|---|---|---|
| `timeline-experimental`（`@game-agent/timeline`） | Timeline 插件 | 不带 `config` 块，所有字段取 schema 默认值；由于 `allowTodo` 默认为 `false`，Timeline 所管理的 agent 中 `todo_write` 会被屏蔽 |

插件注册以下内容：

- 五个面向模型的工具：`timeline_tree`、`timeline_tasks`、`timeline_pull`、`timeline_read` 与 `timeline_reply`；
- `timeline:planning` 系统提示词分节，以及 `timeline:state` 与 `timeline:maintenance` 两个上下文快照；
- `timeline` 会话投影，其视图（任务树、讨论、当前选中的树、报告与最近一次报告错误）会下发给客户端；
- `ctx.timeline` 服务（`TimelineStorage`）与 `timeline/priority` 事件；
- 存在 `commands` 服务时注册 `/timeline` 斜杠命令；
- 存在 `connection` 与 `webServer` 服务时注册带 `edit` 与 `locale` 方法的 `/timeline` RPC 通道；
- 面向其所管理 agent 的定时报告调度器与 Todo 屏蔽。

### 适用场景

当会话承担长时间的多步骤工作、且用户通过客户端关注进度时选用本 bundle：agent 维护带权重的任务树而非扁平清单，已保存的计划在 Host 重启后仍然保留，定时报告会总结发生了哪些变化。对于短会话，或没有持久化会话存储的组成，只保留 `@game-agent/tool-todo`，因为缺少持久化时 Timeline 的写入类工具会失败。

### 最小配置

bundle 插入的这一行就是最小配置；如需修改下表中的默认值，在同一 `id` 上设置 `config` 字段。

```yaml
- id: timeline-experimental
  name: '@game-agent/timeline'
```

热更新字段是 Loader 的 volatile 设置，Timeline 在使用时读取其当前值；其余字段在插件实例的生命周期内固定不变。

| 字段 | 类型 | 默认值 | 热更新 | 说明 |
|---|---|---|---|---|
| `reportsEnabled` | `boolean` | `true` | 是 | 生成新的定时报告；关闭后已保存的报告仍可读取 |
| `intervalMs` | `number` | `900000` | 是 | 两次基础报告之间的最短间隔；取值为 `60000` 到 `86400000` 的整数 |
| `rollupFactors` | `number[]` | `[4, 4]` | 是 | 相邻报告层级周期之间的倍数；最多 4 项，每项大于 `1` 且不超过 `10080`，允许小数；取整后的各级周期必须严格递增，且介于一分钟与七天之间 |
| `language` | `string` | `'ui'` | 是 | 任务树文本、报告摘要与讨论回复所用的语言：`ui` 跟随应用语言，`chat` 不设语言规则，或取 `en`、`zh-CN`、`ja`、`es`、`fr`、`de`、`ru`、`pt` 之一 |
| `progressDecimals` | `number` | `2` | 是 | 任务进度显示的小数位数：`0`、`1`、`2` 或 `3` |
| `segmentedProgress` | `boolean` | `true` | 是 | 把已完成、进行中、待处理或已暂停、受阻的工作显示为按权重划分的进度分段 |
| `allowTodo` | `boolean` | `false` | 是 | agent 预设提供 `todo_write` 时保留该工具；为 `false` 时 Timeline 屏蔽并拦截它 |
| `autoOpenSidebar` | `boolean` | `true` | 是 | 对话中出现第一棵任务树时打开侧边栏 |
| `reminderIterations` | `number` | `24` | 是 | 一个轮次内连续多少次模型请求没有成功的 `timeline_tasks` 更新后发出维护提醒；不超过 `Number.MAX_SAFE_INTEGER` 的正整数 |
| `maxTasks` | `number` | `500` | 否 | 一棵树及一次 `timeline_tasks` 批量更新中的最大任务数；取值为 `1` 到 `1000` 的整数 |
| `maxTrees` | `number` | `30` | 否 | 一个会话中的最大任务树数量；取值为 `1` 到 `100` 的整数 |
| `maxConcurrent` | `number` | `2` | 否 | 同时执行报告操作的最大会话数；取值为 `1` 到 `8` 的整数 |
| `timeoutMs` | `number` | `120000` | 否 | 单次报告尝试（含格式修复）的最长时间；取值为 `1` 到 `600000` 的整数 |
| `maxResponseBytes` | `number` | `65536` | 否 | 单个报告响应可接受的最大字节数；取值为 `1` 到 `1048576` 的整数 |
| `reportMaxTokens` | `number` | `4096` | 否 | 单个报告响应的最大模型 token 数，并进一步受模型默认上限约束；取值为 `1` 到 `32768` 的整数 |
| `reportReasoningEffort` | `string` | 无 | 否 | 可选的推理强度 id，最多 64 个字符；报告模型不支持该值时，报告在发出前即失败 |
| `taskPrompt` | `string` | [`src/defaults.ts`](src/defaults.ts) 中的内置文本 | 是 | 附加在 `timeline_tasks` 描述末尾、而非系统提示词中的任务撰写指引；最多 32768 个字符，可为空 |
| `summaryPrompt` | `string` | [`src/defaults.ts`](src/defaults.ts) 中的内置文本 | 是 | 基础报告与汇总报告的报告重点；1 到 32768 个字符 |
| `levelPrompts` | `string[]` | `[]` | 是 | 各报告层级的附加指引，追加在 `summaryPrompt` 之后；最多 5 项，每项最多 32768 个字符 |

[`src/config.ts`](src/config.ts) 定义了 `Config`、跨字段的报告周期校验与 `liveConfig()`；[`src/policy.ts`](src/policy.ts) 保存固定限制。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **组装**：`apply()` 用 `liveConfig()` 包装 Loader 设置，并按以下顺序解析 `uiLanguage`：`locale` 设置中的偏好、所有者浏览器最近通过 RPC 上报的语言、进程区域设置；不受支持的语言回退为 `en`。随后它注册 `timeline` 投影，构造 `TimelineStorage`，并安装工具、委派屏蔽、命令、指引、提醒与报告调度器。`planningOwner()` 比较 agent 看到的 `timeline_tree` 定义与本次安装自身的定义，因此根作用域安装与带作用域的安装不会同时管理同一个 agent。
- **持久记录**：每次变更都是一条 `plugin:timeline/*` 会话记录（`tree`、`select`、`import`、`import-ready`、`remove`、`annotation`、`reply`、`delivery`、`priority`、`report`、`request`、`failure`）。`TimelineStorage.append()` 按会话串行排队写入，从最新状态推导记录，先经投影折叠以拒绝投影会忽略的变更，再追加记录，并在返回前刷新会话持久化；刷新失败时报 `TIMELINE_PERSISTENCE`。投影保留最近 64 个工具调用 ID，因此重试的调用返回原结果，而不会重复生效。
- **任务语义**：`patchTasks()` 在保存任何内容之前校验整批更新；未知父任务、循环、重复 ID、已完成单位超过总数、待处理任务带有已完成单位，以及对分组任务的状态或进度修改，都会使整批失败。拥有未退役子任务的任务即为分组任务：其进度是子任务进度按 `weight` 的加权平均，在所有子任务完成前上限为 `0.9999`；其状态在所有子任务完成时为 `done`，否则取子任务中依次出现的第一个 `active`、`blocked`、`paused`、`pending`。每次改变任务的折叠都会向该任务的内部历史追加一条修订，其中 `details` 只保留 400 个字符的预览；工具结果不包含这段历史。
- **指引与提醒**：`timeline:state` 按请求信号缓存文本，因此一个轮次只保留一份计划快照。提醒按轮次统计不同的 agent 步骤，并在 `timeline_tasks` 成功返回后重新计数。存储层在刷新一次使任务进入或离开 `P0` 的用户优先级变更后发出 `timeline/priority`；提醒模块随后经 750 ms 防抖，为每个正在运行的所有者 agent 注入一条通知，并移除仍在队列中的上一条通知。
- **Todo 替换与委派**：`allowTodo` 为 `false` 时，对于存储可用、且从父作用域继承了 `todo_write` 的受管 agent，系统施加一条 `deny` 限制，同时由工具守卫以 `TIMELINE_TOOL_UNAVAILABLE` 拒绝残余的 `todo_write` 调用。会话来源为 `subagent` 的 agent 是 worker（受委派执行任务的 agent）：五个规划工具以相同方式被拒绝，它们收到 worker 指引与委派引用，且提醒与报告都不会为它们运行。用户发起的 fork 不是 worker，保留各自的规划工具。
- **定时报告**：对每个受管的非 worker agent，调度器只在 agent 运行期间设置一分钟定时器，因此空闲会话会在下一个轮次补做。调度器从不带 `purpose`、且携带该 agent 请求信号的 `llm/stream` 调用中捕获主模型请求。当距上一份基础报告已过 `intervalMs`、且此后会话记录了工具调用或轮次时间时，基础报告到期；没有新工具调用的区间直接保存 Timeline 语言（`language` 为 `chat` 时为应用语言）的固定「无活动」文本，不发起模型查询。第 `n` 级在其周期（`intervalMs` 依次乘以前 `n` 个汇总倍数并取整）到期后，汇总尚未被使用的第 `n-1` 级报告。最多 `maxConcurrent` 个会话同时执行报告操作，每次尝试受 `timeoutMs` 限制，失败的层级在 agent 运行期间于一分钟后重试。请求在发出前保存为 `plugin:timeline/request`，只存储共享会话前缀之后的消息；失败保存为 `plugin:timeline/failure`，其消息成为视图的 `error`，直到下一份报告保存。关闭 `reportsEnabled` 会中止进行中的报告，且不记录失败。
- **客户端编辑与检查点**：`/timeline` RPC 通道只接受来自 `owner` 主体的 `edit` 与 `locale`；其他调用方得到 `timeline/forbidden`，失败的请求返回 `timeline/request-failed`。`edit` 接受六种动作之一：`annotate` 在任务树、任务或报告上保存一条讨论；`priority` 设置 `P0` 到 `P3` 或清除优先级；`control` 把暂停或继续请求保存为讨论，其结果由投影对照计划进行核对（`applied`、`completed`、`unavailable`、`answered`、`superseded`）；`delivery` 记录 agent 是否接受了控制请求；`import` 与 `remove` 在 `agent.runMaintenance()` 内执行。导入时，系统按相同的任务规则校验 `game-agent-timeline-tree` 第 1 版检查点，从检查点内容（带 `copy` 时从请求 ID）推导树 ID，使重复导入重新打开已有的树；原先处于进行中的叶子任务会被暂停；系统先写入准备记录、再写入就绪标记，因此不会发布不完整的导入；带 `continue` 时会排入一条用户消息，请 agent 继续执行。对话开始后移除任务树时，系统以一条用户消息告知 agent。`/timeline` 命令通过 agent 的 `fs` 服务读取检查点文件，并走同一条导入路径。
- **Fork**：fork 出的会话以自身会话 ID 重放父会话截至 fork 点的 Timeline 记录（报告与报告失败除外），随后丢弃重试回执以及待处理或已回答的控制请求；活动计时从头开始。
- **浏览器界面**：Client 入口通过现有服务注册侧边栏、输入区进度条和任务回执。其 `plugins.item` 设置贡献按请求呈现 `summary` 或 `page`，并通过 `configForms.whileServed` 跟随 Host namespace。设置写入保留已接受的 revision；请求失败时保留草稿。仅当已接受的 `autoOpenSidebar` 设置启用且视口宽于 768 px 时，第一棵新任务树才自动打开侧边栏；窄窗口仍可使用输入区进度条。浏览器使用 `Checkpoint.fromTree()` 导出检查点；导入、移除、优先级、讨论及暂停/继续请求均走现有仅所有者可用的 Host 通道。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、`Config` 重导出与 `apply()` 组装 |
| [`src/config.ts`](src/config.ts) | 设置 schema、报告周期校验与 `liveConfig()` |
| [`src/defaults.ts`](src/defaults.ts) | `taskPrompt` 与 `summaryPrompt` 的默认文本 |
| [`src/policy.ts`](src/policy.ts) | 分钟下限、提示词长度上限、默认节奏、七天历史窗口、讨论数上限、输出语言与固定文本 |
| [`src/periods.ts`](src/periods.ts) | 活动区间、报告周期及其校验，以及时长格式化 |
| [`src/records.ts`](src/records.ts) | 任务、任务树、报告、讨论与回执的 schema；`plugin:timeline/*` 记录声明 |
| [`src/tasks.ts`](src/tasks.ts) | `patchTasks()`、修订历史、优先级与进度计算 |
| [`src/receipts.ts`](src/receipts.ts) | 单次 `timeline_tasks` 批量更新的变更回执 |
| [`src/projection.ts`](src/projection.ts) | `timeline` 会话投影、记录折叠、fork 继承与活动保留 |
| [`src/storage.ts`](src/storage.ts) | `TimelineStorage`（`ctx.timeline`）：串行写入、用户编辑、导入与移除，以及 RPC 处理器 |
| [`src/protocol.ts`](src/protocol.ts) | RPC 通道与方法名；编辑请求与结果的 schema |
| [`src/controls.ts`](src/controls.ts) | 暂停与继续请求的重叠判断与核对 |
| [`src/checkpoint.ts`](src/checkpoint.ts) | 可移植检查点格式、2 MiB 上限与导入恢复 |
| [`src/tools.ts`](src/tools.ts) | 五个面向模型的工具 |
| [`src/guidance.ts`](src/guidance.ts) | 规划分节、轮次开始时的计划上下文与 Todo 屏蔽 |
| [`src/reminders.ts`](src/reminders.ts) | 维护提醒上下文与 `P0` 优先级通知 |
| [`src/delegation.ts`](src/delegation.ts) | 规划归属、worker 识别、委派上下文与 worker 工具屏蔽 |
| [`src/reports.ts`](src/reports.ts) | 报告调度器、汇总报告与主请求捕获 |
| [`src/summary.ts`](src/summary.ts) | 单次不带工具的报告查询、请求记录、响应限制与格式修复 |
| [`src/prompt.ts`](src/prompt.ts) | 报告风格文本与摘要解析 |
| [`src/command.ts`](src/command.ts) | `/timeline` 检查点导入命令 |
| [`src/error.ts`](src/error.ts) | `TimelineError` 与参数解析 |
| [`game-agent.patch.yml`](game-agent.patch.yml) | 插入 `timeline-experimental` 的 bundle 补丁 |
| [`package.json`](package.json) | 声明 `gameAgent.bundle.patch`、浏览器模块注入及 Host、Client、补丁和区域语言导出 |
| [`src/client/index.ts`](src/client/index.ts) | 浏览器界面、语言同步、所有者操作和按 namespace 可用性注册的设置 |
| [`src/client/Settings.tsx`](src/client/Settings.tsx) | Plugins 卡片摘要和完整设置编辑器 |
| [`src/client/Panel.tsx`](src/client/Panel.tsx) | Session 所属的任务树、报告、历史和详情导航 |
| [`src/client/TaskDock.tsx`](src/client/TaskDock.tsx) | 输入区进度条 |
| [`src/client/TreeTransfer.tsx`](src/client/TreeTransfer.tsx) | 浏览器检查点导出和由 Host 支撑的导入/移除 |
| [`src/client/timeline.css`](src/client/timeline.css) | 使用当前语义 token 的原有 Timeline 布局 |
| [`tsdown.config.ts`](tsdown.config.ts) | 共享 Client 打包预设；`lib/client.js` 是浏览器模块加载器产物 |
| [`locale/en.json`](locale/en.json) | 插件标题与描述；同目录下另有七种语言的译文，详细用法保留在本 README 中 |

`src/reports.ts` 中的报告调度器、`src/summary.ts` 中的辅助调用机制与 `src/prompt.ts` 中的报告角色改编自 kermanx 的 progress-check 插件（MIT）。

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/experimental/`](../README.zh.md) — 实验性包的分组概览。
- [`@game-agent/tool-todo`](../../todo/tool-todo/README.zh.md) — `allowTodo` 为 `false` 时被 Timeline 屏蔽的清单工具。
- [`@game-agent/tools`](../../core/tools/README.zh.md) — 规划工具与屏蔽机制所依赖的注册表、限制与守卫。
- [`@game-agent/system-prompt`](../../core/system-prompt/README.zh.md) — 承载 Timeline 指引的分节与上下文快照。
- [`@game-agent/session-projection`](../../session/session-projection/README.zh.md) — 投影注册与 `timeline` 视图的下发。
- [`@game-agent/subagent`](../../subagent/subagent/README.zh.md) — 会话来源为 `subagent` 的受委派 worker 会话。
- [`@game-agent/commands`](../../interaction/commands/README.zh.md) — `/timeline` 背后的斜杠命令注册表。

-----

<a id="model-experience"></a>
## 模型体验

### 规划指引与轮次上下文

#### 模型看到什么

`## Task planning with Timeline` 系统分节（`timeline:planning`，顺序 120）要求 agent 在多步骤工作前复用或新建任务树，在检查点用 `timeline_tasks` 更新叶子任务，在对已规划工作给出最终答复前调用 `timeline_pull`，并在委派时由自己掌管共享的任务树。当 `language` 解析为固定语言时，该分节追加一条只适用于 Timeline 任务树内容的语言规则。受委派的 worker 则收到 `## Shared task planning` 分节，要求它们向父 agent 报告所分配的任务树与任务 ID、结果和阻塞项。

轮次开始时，`timeline:state` 上下文以 `Current Timeline plan (turn-start state, not a new request):` 开头，后接 JSON：选中树的 ID；每棵树的 ID、标题、推导状态与未完成叶子数；对选中的树，按优先级列出最多 12 个未完成叶子（备注截断为 160 个字符）及其上级分组；用户设置了优先级的可执行叶子；以及最多 12 条未处理讨论和一条处理说明。没有任务树且没有未处理讨论时该上下文为空；存储不可用时则是一条固定提示，要求继续常规工作。worker 看到的则是委派引用（父会话、计划所有者、当前任务树）。

在一个轮次内连续 `reminderIterations` 次模型请求都没有成功的 `timeline_tasks` 结果后，`timeline:maintenance` 上下文追加一行任务进度检查提示。当用户的优先级编辑使任务进入或离开 `P0` 时，正在运行的所有者 agent 会收到一条 `Timeline priority update` 用户消息，列出可执行的带优先级任务。

#### Token 影响

管理者分节为每次请求增加约 150 个单词。计划预览随选中的树增长，上限为各项 12 条，另外每棵其他树占一条简短条目；维护提示与优先级通知只在触发时出现。

#### KV Cache 影响

分节文本只在解析出的 Timeline 语言变化时改变，此时系统前缀随之改变。计划预览每个轮次只捕获一次，并以用户角色上下文消息进入 transcript（文本记录），因此轮次内的编辑不会改写先前的请求内容。切换 `allowTodo` 会在受管 agent 的工具列表中加入或移除 `todo_write`。

### `timeline_tree`

#### 模型看到什么

`timeline_tree({ action: 'start' | 'select', id?, title?, description? })`。`start` 需要 1 到 120 个字符的标题和可选的最多 320 个字符的描述，拒绝 `id`，并创建、选中一棵由 Host 根据工具调用 ID 推导出 ID 的任务树；会话中的任务树达到 `maxTrees` 后，`start` 失败。`select` 只接受一个已有的 `id`。结果为 JSON `{ activeTree, trees: [{ id, title }] }`。

#### Token 影响

每次请求多一个小型 schema；每个结果列出会话中所有任务树的 ID 与标题。

#### KV Cache 影响

插件挂载期间 schema 不变，保持在稳定的请求前缀中。

### `timeline_tasks`

#### 模型看到什么

`timeline_tasks({ tree?, tasks: [{ id, parent?, title?, description?, status?, done?, weight?, note?, details?, subtree? }] })` 以原子方式修改一棵树（默认为选中的树）并选中它。任务 ID 为 1 到 80 个字符；新任务需要 1 到 120 个字符的标题；`description` 最多 320 个字符，`note` 最多 400 个，`details` 最多 4000 个。`status` 取 `pending`、`active`、`paused`、`blocked`、`done`、`retired` 之一；`done` 为 `[completed, total]`，省略 `status` 时据此设为 `pending`、`active` 或 `done`；`weight` 是同级任务之间的正数相对工作量，默认 `1`；`subtree: true` 只能与 `status: 'retired'` 同用。对已有任务的更新设置了 `status`、`done`、`parent` 或 `weight`，或任务进入 `paused`、`blocked`、`retired` 时，必须提供 `note`；分组任务从不接受 `done`，只在以 `subtree: true` 退役时接受 `status`。`taskPrompt` 非空时，描述末尾附有 `Task writing guidance:` 及该文本。结果为 JSON `{ tree, progress, priorities }`，其中 `progress` 是该树的 `{ progress, status }` 或 `null`，`priorities` 列出跨所有任务树、最多 12 个用户设置了优先级的进行中或待处理叶子。最多含六条任务预览的变更回执以展示元数据的形式送达客户端，不出现在结果文本中。

#### Token 影响

五个工具中最大的 schema，外加 `taskPrompt` 文本，出现在每次请求中；每次调用增加其批量内容与一段简短的 JSON 结果。

#### KV Cache 影响

`taskPrompt` 不变时 schema 保持稳定。修改 `taskPrompt` 只改变本工具的描述；其他工具 schema 与系统分节保持不变。

### `timeline_pull`

#### 模型看到什么

`timeline_pull({ tree?, limit? })` 读取一棵树（默认为选中的树），但不选中它。结果为 JSON `{ tree, next, counts, tasks, total, hasMore }`，最近一次报告失败时另含 `error`。仍有进行中或待处理叶子时 `next` 为 `work`，只剩受阻叶子时为 `recheck-blocked`，其后依次为 `paused`、`done`，树为空或不存在时为 `plan`。`tasks` 按有效的用户优先级列出候选叶子，同级时进行中优先于待处理；已暂停的叶子只计数、从不推荐。`limit` 取值为 1 到 `maxTasks`，默认取 12 与 `maxTasks` 中较小者。

#### Token 影响

一个小型 schema；每个结果受 `limit` 约束，且不含任务详情。

#### KV Cache 影响

schema 文本中嵌入了 `maxTasks`，该值在插件实例内固定，因此 schema 保持在稳定的请求前缀中。

### `timeline_read`

#### 模型看到什么

`timeline_read({ tree?, task?, report?, annotation?, status?, limit? })` 从不改变选中状态。单独传入 `report` 或 `annotation` 时，返回一份已保存的报告及其讨论，或一条讨论及其任务树、任务或报告上下文。传入 `status` 或 `limit` 时，返回叶子列表（默认 `unfinished`，`limit` 为 1 到 50，默认 12），附带未处理讨论数，且不能与 `task` 同用。其他情况下，返回选中或指定的树及其全部任务（含 `details`），或只返回指定的 `task` 及树摘要，同时附带任务树列表、报告总数与最近三份报告、相关讨论以及最近一次报告错误。

#### Token 影响

一个小型 schema。完整读取会随任务树增长，因为它包含每个任务的详情；状态查询与单项读取保持较小。

#### KV Cache 影响

插件挂载期间 schema 不变，保持在稳定的请求前缀中。

### `timeline_reply`

#### 模型看到什么

`timeline_reply({ id, text })` 为一条讨论保存一条 1 到 4000 个字符的回复；已保存的回复不能被替换，重复提交相同文本会被接受。描述要求 agent 先在受影响的叶子上记录所请求的暂停或继续，再确认该请求。对普通讨论，结果为 JSON `{ annotation, resolved: true }`；对暂停或继续请求，结果为 `{ annotation, replied: true, planState }`，其中 `planState` 是核对后的结果或 `unconfirmed`。

#### Token 影响

一个小型 schema；每次调用增加回复文本与一行结果。

#### KV Cache 影响

插件挂载期间 schema 不变，保持在稳定的请求前缀中。

### 定时报告

#### 模型看到什么

每份报告都是一次独立请求，`purpose` 为 `timeline-report`，使用主 agent 的模型路由。基础报告复制所捕获主请求的字符串系统提示词与消息（不含工具定义），并追加一条用户消息：以 ISO 时间表示的报告区间、作为报告重点的 `summaryPrompt`、层级提示词、带 JSON 结构 `{ progress, uncertainties, userActions }` 的固定报告风格、可选的语言规则，以及用于对比的上一份基础报告摘要。汇总报告以报告风格作为系统提示词，并发送一条包含子报告摘要的用户消息。响应必须是 JSON，含 1 到 4 条 `progress`，`uncertainties` 与 `userActions` 各最多 2 条，每条不超过 320 个字符（中文或日文为 160 个），且不含换行或反引号。无效响应会触发一次只包含草稿与校验问题的修复请求；调用工具的响应会使该报告失败。

#### Token 影响

有新工具调用的基础报告会把所捕获的主对话作为输入重新发送，并附一个简短问题，其响应受 `reportMaxTokens` 与 `maxResponseBytes` 限制。汇总报告只发送子报告摘要。没有新工具调用的区间不发起请求。

#### KV Cache 影响

报告请求在主对话之外运行，从不向主对话追加或改写内容，因此主请求前缀不受影响。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下为对照 `src/` 下源码与 `tests/` 下测试核实的当前行为：

- **浏览器产物须主动启用**：默认 Web 组成不挂载 Timeline。overlay 需要已构建的 Web 前端和本包 Client 产物；headless 组成没有浏览器面板。
- **设置 namespace 固定**：浏览器读取 `timeline-experimental`。重命名 Host 行不会自动重映射 namespace；只有共享 describe 镜像包含该 namespace 时，Plugins 卡片才保持注册。
- **展示元数据仅含文本**：语言资源提供标题和说明，不另设详情页。包图标有意缺省；当前设置卡片使用文字标签，侧边栏使用自身的 Client 图标。
- **浏览器认证独立进行**：全部 11 个 Client spec 文件均已恢复，包括设置、请求、释放、失败、滚动和检查点用例；本包变更不提供已部署或录制会话 Web 的端到端运行。
- **必须有持久化**：除非会话持久化后端确认刷新成功，否则 `timeline_tree`、`timeline_tasks` 与 `timeline_reply` 以 `TIMELINE_PERSISTENCE` 失败，客户端编辑也会失败；刷新未被确认的报告从不发出。
- **容量上限**：每个会话最多 `maxTrees` 棵树（上限 100），每棵树及每次批量更新最多 `maxTasks` 个任务（上限 1000）；每个会话最多 512 条讨论；序列化后超过 2 MiB 的任务树记录会被拒绝；检查点文件限制为 2 MiB、1000 个任务与 10000 条讨论。
- **报告保留**：实时视图只保留结束时间在最新报告结束时间前七天以内的报告，最多 50400 份；更早的报告只留在会话日志中。
- **报告调度**：报告只在所有者 agent 运行期间生成，空闲后在下一个轮次补做；subagent 会话从不生成自己的报告。失败的层级在一分钟后重试，其消息留在视图的 `error` 中，直到之后有报告保存成功。
- **提醒范围**：计划未更新的计数在每个轮次重新开始，因此维护提醒只会在一个轮次内达到 `reminderIterations` 次模型请求后出现。
- **屏蔽缺口**：显式的 agent 本地 `todo_write` 或规划工具覆盖仍留在工具列表中；守卫改为以 `TIMELINE_TOOL_UNAVAILABLE` 拒绝其调用。
- **控制确认**：暂停与继续的结果只反映已记录的计划状态，从不代表外部副作用；在一条待处理请求创建后两分钟内，针对重叠目标的新请求会复用该待处理请求。
- **命令前提**：`/timeline @file` 只在 agent 空闲时导入，且要求 agent 上存在 `fs` 服务；不带输入时只返回用法文本。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
