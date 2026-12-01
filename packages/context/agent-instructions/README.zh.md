---
description: "工作区指令加载插件（AGENTS.md / CLAUDE.md），在按链路划分的字节上限内注入基线指令与文件访问触发的增量指令。"
kind: "package-reference"
---

# @game-agent/agent-instructions

[English](README.md) | 中文

## 概述

`@game-agent/agent-instructions` 从用户全局目录（`$GAME_AGENT_HOME`、`$AGENTS_HOME`）与祖先工程目录加载 `AGENTS.md`、`CLAUDE.md` 及本地覆盖文件，并在首步模型请求前将其作为持久化上下文注入。当 `read`、`write` 或 `edit` 工具访问更深层目录时，插件按需扫描嵌套指令文件并增量对账新增、修改或删除的内容。用户全局链路与工程链路各自独立受必填参数 `maxBytes` UTF-8 字节上限约束，并在同目录候选组内对去空白后的重复内容去重。若运行环境中未挂载 `ctx.fs`，插件会安全退化为空操作。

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

将 `@game-agent/agent-instructions` 与 `@game-agent/agent`、`@game-agent/working-directory` 及可选的 `@game-agent/fs` 提供方一同挂载。

### 何时选用

当编程或工作区 agent（智能体）需要自动遵循用户全局配置、工程根目录及子目录下的 `AGENTS.md` / `CLAUDE.md` 规范时，选用本包。在不存在工作区文件系统或指令文件的纯游戏协议模拟中，无需挂载本包。

### 最小配置

`@game-agent/base` 默认以 `maxBytes: 65536` 挂载本插件；`maxBytes` 为必填项，非正数或非有限数值会禁用加载：

```yaml
- id: agent-instructions
  name: '@game-agent/agent-instructions'
  config:
    maxBytes: 65536
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `maxBytes` | `number` | 必填 | 每条链路的 UTF-8 字节上限（用户全局链路与工程链路各自受 `maxBytes` 限制，合并后至多 `2 * maxBytes`）；`<= 0` 或非有限值时禁用加载。 |
| `projectRootMarkers` | `string[]` | `['.git']` | 从 `cwd` 向上查找工程根目录边界时检查的目录项名称列表。 |
| `maxSourceBytes` | `number` | `1048576` | 读取单个指令文件的正整数字节上限；超出该大小的文件将被忽略。 |
| `instructionFileCandidates` | `string[]` | `['AGENTS.md', 'CLAUDE.md']` | 同目录内按优先级排序的候选文件名；去空白后内容相同的后续候选折叠至首个文件。 |
| `localInstructionFileCandidates` | `string[]` | `['AGENTS.local.md', 'CLAUDE.local.md']` | 在基础候选之后加载的本地覆盖文件名列表，适用相同的同目录去重规则；传 `[]` 禁用本地覆盖。 |

`Config`、`discoverBaselineInstructionFiles`、`loadBaselineInstructions` 与 `renderAgentInstructions` 详见 [`src/index.ts`](src/index.ts) 与 [`src/config.ts`](src/config.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

插件在每个会话内维护基线身份标识与 `FsVersion` 元数据缓存，使未变化的文件在后续步骤中跳过重复内容读取。

### 设计理念

- **基线发现与预算分配**：[`src/files.ts`](src/files.ts) 解析 `$GAME_AGENT_HOME` / `$AGENTS_HOME` 以及从 `projectRoot` 到 `cwd` 的祖先链；[`src/render.ts`](src/render.ts) 分别在 `maxBytes` 内渲染两条链路（超限时优先省略最外层祖先文件，再对最具体的末位文件二分截断），并将合并内容包装在 `<system-reminder>...</system-reminder>` 中。
- **增量对账**：[`src/state.ts`](src/state.ts) 将已进入历史 surfaces 的 `'agent-instructions'` 变更记录与实时 `ctx.fs` 探测结果（[`src/digest.ts`](src/digest.ts) 计算的 `FsVersion` 与 SHA-1 摘要）对比，仅在渲染结果有实际变化时生成 `set`、`replace` 或 `remove` 过渡消息。
- **步骤边界安全的触达队列**：`tools/result` 收集成功的 `read`、`write` 与 `edit` 调用中的 `file_path` 参数（并将子调用触达路径冒泡至外层调用），若当前存在活跃步骤则延后至 `step/end` 之后入队刷新，并在 `agent/pre-step` 中与 `agent.inbox` 同步落定。

### 源码导航

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 函数式插件（`name`、`inject`、`Config`、`apply`）、收件箱同步及 `agent/pre-step` / `tools/result` 钩子 |
| [`src/config.ts`](src/config.ts) | `Config` schema、`resolveConfig()`、`resolveDiscoveryConfig()` 与 `workspaceBaselineIdentity()` |
| [`src/files.ts`](src/files.ts) | 工程根定位、祖先/子孙目录遍历、去重及受限 `ctx.fs` 读取 |
| [`src/render.ts`](src/render.ts) | `<system-reminder>` 渲染、作用域键编码与双链路 UTF-8 字节预算控制 |
| [`src/state.ts`](src/state.ts) | `MessageSourceMap['agent-instructions']` 声明、版本缓存与 `reconcileInstructionContext()` |
| [`src/digest.ts`](src/digest.ts) | `instructionContentSha1()` 与 `trimmedInstructionDigest()` 摘要辅助函数 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [上下文分组总览](../README.zh.md) — 对比 `packages/context/` 下的全部上下文注入包。
- [`@game-agent/fs`](../../fs/fs/README.zh.md) — 用于发现、探测和读取指令文件的可选 `ctx.fs` 提供方。
- [`@game-agent/working-directory`](../../session/working-directory/README.zh.md) — 解析作为发现基准的会话工作目录。
- [`@game-agent/home-paths`](../../util/home-paths/README.zh.md) — 解析 `$GAME_AGENT_HOME` 与 `$AGENTS_HOME` 用户全局目录。

-----

<a id="model-experience"></a>
## 模型体验

### 工作区指令消息

#### 模型看到什么

在首步请求前（以及嵌套目录首次被触达或指令文件发生变更时），模型会看到包裹在 `<system-reminder>...</system-reminder>` 中的用户角色持久化消息，内含基线段落（`Instructions from: <displayPath>`）或变更段落（`Additional instructions from:`、`Updated instructions from:`、`Instructions removed:`），超出 `maxBytes` 时还包含截断与省略提示行。

#### Token 影响

初始基线在用户全局与工程两条链路上合计至多占用 `2 * maxBytes` UTF-8 字节；后续步骤若无文件触达或 `FsVersion`/摘要检测未发现改动，则不会额外增加任何 token。

#### KV Cache 影响

基线与增量指令均作为持久化对话历史消息写入，而不改动静态系统提示词（system prompt），因此在指令文件未变化期间可稳定保持前缀 KV Cache 命中率。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts)、[`src/config.ts`](src/config.ts) 与 [`src/state.ts`](src/state.ts) 源码验证的当前限制如下：

- `maxBytes` 没有 schema 默认值，必须显式配置；同时运行时需要存在 `ctx.fs`，否则插件仅作空操作。
- 动态嵌套发现仅跟踪成功执行且携带字符串 `file_path` 参数的 `read`、`write` 与 `edit` 工具调用；仅由 Shell 命令修改的文件需等上述受跟踪文件工具触达相应目录后才会被重新扫描。
- 单文件体积超过 `maxSourceBytes`（默认 `1,048,576` 字节）的指令文件会被静默跳过，不做部分读取。
- `projectRoot` 会基于 `projectRootMarkers`（`['.git']`）动态重新查找；会话中途增删标记目录会改变相对作用域键与既有基线的对应关系。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
