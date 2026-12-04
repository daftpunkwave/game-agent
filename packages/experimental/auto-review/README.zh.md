---
description: "实验性 Auto 权限预设：每次工具调用前，系统向会话的模型单独发起一次审查请求来允许或拒绝该调用，被拒绝的调用转交用户审批或直接失败。"
kind: "package-bundle"
---

# @game-agent/experimental-auto-review

[English](README.md) | 中文

## 概述

`@game-agent/experimental-auto-review` 新增 `auto` 权限预设。在使用该预设的会话中，每次工具调用都会先以一次单独的审查请求发给会话当前的模型，由模型对照用户的要求判定调用的风险等级并允许或拒绝。获准的调用继续执行；被拒绝的调用等待用户审批，若会话的审批策略为 `never` 则直接失败。需要用模型审查取代例行审批提示时选用本包；每次受审调用都会多花一次模型请求。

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

在 `$GAME_AGENT_HOME/profiles/<name>` 下某个 profile 的 `gameAgent.profile.bundles` 中，把 `"@game-agent/experimental-auto-review"` 列在 `"@game-agent/base"` 之后，然后用 `pnpm game-agent --profile <name>` 启动。插件注入 `approval`、`llm`、`permissionPresets`、`sessions`、`tools` 与 `workingDirectory`，这些服务均由 `@game-agent/base` 挂载。

```json
{
  "name": "game-agent-profile-auto-review",
  "private": true,
  "dependencies": {},
  "gameAgent": {
    "profile": {
      "bundles": ["@game-agent/base", "@game-agent/experimental-auto-review"]
    }
  }
}
```

Auto 按会话选择，例如使用 `/permission auto` 命令；它不能作为新会话的默认预设。该预设由沙箱模式 `danger-full-access` 与审批策略 `ask` 组成。

### 包含的变更与能力

[`game-agent.patch.yml`](game-agent.patch.yml) 插入一行：

| 行 | 职责 | 详情 |
|---|---|---|
| `auto-review`（`@game-agent/experimental-auto-review`） | Auto 预设与审查关卡 | 挂载期间在预设目录中发布 `auto`，并审查使用该预设的会话中的工具调用；不声明 `Config` |

每个原生工具调用以及 `run_code` 程序中每个已启动的内部调用都会受审；外层 `run_code` 调用本身不受审。没有 agent（智能体）的调用以及使用其他预设的会话中的调用原样放行。审查结果按下表决定调用的去向：

| 审查结果 | 调用的结果 |
|---|---|
| `allow` | 由其余 `tools/pre-execute` 监听器照常决定 |
| `deny`，会话审批策略为 `never` | 以 `AUTO_REVIEW_DENIED` 失败；工具主体不执行 |
| `deny`，其他审批策略 | 其余监听器的拒绝保持有效；否则请用户审批该调用，审查方给出理由时一并展示 |
| 没有有效判定 | 以 `AUTO_REVIEW_FAILED` 失败；工具主体不执行 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

`apply()` 以 `prepend: true` 注册一个 `tools/pre-execute` 监听器，使审查先于其他监听器运行，并调用 `permissionPresets.registerAuto()`，在插件存续期间把 `auto` 列入预设目录。对每次受审调用，插件冻结一份快照：会话最近一次请求头中的提供方与模型、`ctx.workingDirectory.ensure()` 给出的工作目录，以及会话当前视图上按顺序保留的各条目，最后一条是待审调用。缺少请求头，或待审调用缺失、有歧义、与其日志事实不符时，插件抛出错误，该调用以 `AUTO_REVIEW_FAILED` 失败。

快照通过 `ctx.llm.stream` 以 `purpose: 'auto-review'` 与 `temperature: 0` 只发送一次；该请求从不写入会话日志。回复必须是零个或多个推理块后接一个文本块，文本块内容为六种合法 JSON 形态之一，并以 `stop` 结束；其他任何回复都使审查失败。会话的审批策略覆盖为 `never` 时，`deny` 即为最终结果。否则监听器先运行其余监听器，在它们放行时返回 `ask` 判定，其本地化提示文本来自 [`src/locales.ts`](src/locales.ts)，并原样保留审查方的理由。

资源释放时，插件停止受理审查，Auto 会话中的调用在分派前即被取消。若应用仍在运行时移除插件，插件把所有使用 `auto` 的存活会话切换到 `danger-full-access` 预设；应用关闭时则保留原选择。进行中的审查会被中止并等待其结束。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、审查策略、快照构建、判定解析与 `apply()` |
| [`src/locales.ts`](src/locales.ts) | 调用被拒时审批提示的八种语言文本 |
| [`game-agent.patch.yml`](game-agent.patch.yml) | 插入 `auto-review` 行 |
| [`locale/en.json`](locale/en.json) 及七种译文 | 插件展示标题与说明；详细用法保留在本 README 中 |
| [`package.json`](package.json) | 声明 `gameAgent.bundle.patch`，并把被注入服务所在的包列为对等依赖（peer dependency） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/experimental/`](../README.zh.md) — 实验性包的分组概览。
- [`@game-agent/permission-presets`](../../interaction/permission-presets/README.zh.md) — 负责 `auto` 预设的定义与预设切换。
- [`@game-agent/user-approval`](../../interaction/user-approval/README.zh.md) — 审批策略，以及被拒调用发起的审批提示。
- [`@game-agent/tools`](../../core/tools/README.zh.md) — `tools/pre-execute` waterfall（瀑布式事件），以及拒绝如何变为工具结果。
- [`@game-agent/tool-executor-ptc`](../../core/tool-executor-ptc/README.zh.md) — 内部调用会受审的 `run_code` 程序。

-----

<a id="model-experience"></a>
## 模型体验

### 审查请求

#### 模型看到什么

系统提示词是 [`src/index.ts`](src/index.ts) 中固定的审查策略。它要求审查方按待审调用的实际效果分级：`low`（普通的项目内工作，如读取、写入、测试与构建；一律允许）、`medium`（如删除既有状态、强制推送、访问生产环境、外部写入或权限变更；仅当当前用户或直接父级指令明确授权该操作、目标与范围时才允许）或 `high`（敏感数据跨越信任边界外发；一律拒绝），并且只回答一个 JSON 对象，例如 `{"risk":"low","decision":"allow"}`；拒绝时可附带 `reason`。

所有消息都是用户消息。第一条携带 `ENVIRONMENT` 与工作目录；其后每条按顺序对应会话当前视图上的一个 JSON 条目：标注来源角色的文本块（`user-instruction`、`direct-parent-instruction`、表示项目指令的 `constraint`、表示压缩（compaction）检查点的 `checkpoint`，或 `fact`）、作为 `fact` 的非文本块、带原始参数的历史工具调用，以及本会话中已受审工具的 schema，每个 schema 置于首次使用它的调用之前。最后一条是待审调用；其工具的 schema 一定出现在它之前。assistant 文本与工具结果不会发送。

#### Token 影响

每次受审调用多一次请求。请求输入为审查策略加上保留的会话历史，因此随会话增长；输出为任意推理块之后的一个简短 JSON 对象。

#### KV Cache 影响

审查策略固定不变，每个条目各自渲染为一条消息，并在同一会话后续的审查中保持逐字节一致，因此每次审查的消息都是在上一次审查的消息（含其待审调用）之后追加。只在消息末尾或显式标记处缓存的提供方也能复用之前的历史。之前审查展示过的 schema 只保存在内存中；插件重启后不再重复这些 schema，下一次审查与上一次共享的前缀因此变短。

### 受审的 agent

#### 模型看到什么

获准的调用看起来毫无变化：插件不添加任何工具、提示词段落或消息。最终拒绝返回 `Error: Auto review rejected tool "<name>"; its body was not executed`，不含审查方的理由，理由保留在结果的错误信息中供客户端使用。审查失败返回 `Error: Auto review of tool "<name>" failed; its body was not executed: <message>`。转交用户的调用与其他审批请求的结束方式相同。

#### Token 影响

每个被拒或失败的调用多一条简短的错误结果；获准的调用不增加任何内容。

#### KV Cache 影响

审查请求从不写入会话日志，因此 agent 的请求前缀不变；拒绝与失败结果和其他工具结果一样进入 transcript（文本记录）。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下为对照 [`src/index.ts`](src/index.ts) 与 `@game-agent/permission-presets` 核实的当前行为：

- 审查方使用会话最近一次请求的提供方与模型；没有可另选审查模型的设置。
- 每次受审调用都要等待审查方的完整回复，且请求携带保留的会话历史，因此延迟与成本随会话增长。
- 审查失败即拒绝且不重试：缺少请求头、会话日志事实不一致，或回复不属于六种 JSON 形态之一，都会使调用以 `AUTO_REVIEW_FAILED` 失败。
- 审查方看不到 assistant 文本与工具结果，只能看到[模型体验](#model-experience)中列出的条目。
- Auto 使用沙箱模式 `danger-full-access`，获准的调用以进程的全部权限运行。
- 应用运行期间移除插件，会把所有使用 `auto` 的存活会话切换到 `danger-full-access`，此后这些会话不再受审；插件缺席时，以 `auto` 存储的会话无法恢复。
- `tests/auto-review.e2e.ts` 不在默认测试运行中；对本包而言，`pnpm test` 只运行 `tests/auto-review.spec.ts`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
