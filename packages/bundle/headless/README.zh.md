---
description: "叠加于 @game-agent/base 之上的单次直连 Agent 运行 bundle，包含命令行解析（./startup）、Session 接管与有界 --json 事件流。"
kind: "package-bundle"
---

# @game-agent/headless

[English](README.md) | 中文

## 概述

`@game-agent/headless` 将单次 CLI（命令行界面）任务执行模式直接叠加在 `@game-agent/base` 之上，不启动 HTTP 服务、Web 界面或交互式凭证库。`@game-agent/app-boot` 内置的 `headless` profile 模板依次组合 `@game-agent/base` 与 `@game-agent/headless`。运行 `game-agent --profile headless "<task>"`（或通过 `stdin` 传入任务）即可驱动单轮 `Agent` 执行直至完全停稳（quiescence），向 `stderr` 流式输出推理过程，并向 `stdout` 打印最终回复或有界 NDJSON 运行事件流（`--json`）。通过 `--session-id` 恢复会话要求工作目录一致，且不支持预设托管会话或 subagent 会话。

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

### 在 profile 中启用本 bundle

在 `gameAgent.profile.bundles` 中将 `"@game-agent/headless"` 置于 `"@game-agent/base"` 之后，或直接通过 `game-agent` 启动内置 `headless` profile：

```json
{
  "name": "game-agent-profile-headless",
  "private": true,
  "dependencies": {},
  "gameAgent": {
    "profile": {
      "bundles": ["@game-agent/base", "@game-agent/headless"]
    }
  }
}
```

```sh
pnpm game-agent --profile headless "run the tests"
echo "summarize changes" | pnpm game-agent --profile headless
pnpm game-agent --profile headless --json "inspect package.json"
pnpm game-agent --profile headless --session-id session-123 --permission-mode workspace-write --add-dir /repo/.git "commit"
```

### 包含的变更与能力

[`game-agent.patch.yml`](game-agent.patch.yml) 在 `@game-agent/base` 之上叠加了五项调整（由 `startup` 解析 `--profile headless` 之后的命令行参数，并由运行器插件执行任务）：

| 补丁目标 / 插件 | 职责 | 详情 |
|---|---|---|
| `system-prompt`（覆写） | 设置编码人格设定 | 将 `personaPrefix` 设为 `"You are a coding agent powered by the {{model}} model."` |
| `headless-startup`（`@game-agent/headless/startup`） | 解析内部 CLI 参数 | 注入 `cmdlineArgs`；解析 `[task...]`（`-` 读取 `stdin`）、`--json`、`--session-id <id>`、`--permission-mode <preset>`、`--approval-policy <policy>`、可重复 `--add-dir <path>` 与 `--help`；提供 `ctx.headlessStartup` |
| `headless-runner`（`@game-agent/headless`） | 驱动单次运行区间 | 注入 `headlessStartup`、`agentDefaultModel`、`agents`、`sessions`（读取 `ctx.get('appExit')`）；创建或恢复一个 `Agent`，等待所有 subagent 完成，刷新 `Session`，并在 `completed` 时退出 `0`，否则退出 `1` |
| `sandbox-policy`（覆写） | 授予 CLI `--add-dir` 目录 | 保留 `GAME_AGENT_PERMISSION_MODE ?? 'workspace-write'` 与 `process.cwd()`，并追加 `additionalWritableRoots: !!js ctx.headlessStartup.additionalWritableRoots` |
| `hmr`、`credentials`、`authorization`（禁用） | 保持单次执行边界 | 设 `disabled: true`，使单次任务直接依赖启动期环境变量而非 HMR（热模块替换）或交互式凭证库 |

`headless-runner` 也支持直接在配置补丁中设置 `Config` 字段 `task`、`sessionId`、`json`、`permissionMode` 与 `approvalPolicy`（其中 `permissionMode` 与 `approvalPolicy` 以 `ctx.headlessStartup` 传入的 CLI 参数优先）。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

[`src/startup.ts`](src/startup.ts) 使用 Commander（`parseCmdline`）解析内部参数并提供 `HEADLESS_STARTUP_SERVICE`（`ctx.headlessStartup`），若在启用 `--json` 时发生语法校验错误，会先向 `stdout` 输出 `type: 'error'` 的 JSON 行再退出。[`src/index.ts`](src/index.ts) 会先等待 `ctx.get('loader')?.await()` 以确保同级工具全部挂载完毕，随后校验权限预设、审批策略与 `--add-dir` 前置条件，通过 `agent.followup` 提交任务，循环等待 `agent.whenIdle()` 与 `subagents?.waitForTreeWork(agent)`，调用 `sessions.flush(agent.session)` 刷盘，并从持久化 `session` 事件中汇总最终输出。[`src/json-stream.ts`](src/json-stream.ts) 借助远程客户端共用词汇的 [`@game-agent/session-run-events`](../../session/session-run-events/README.zh.md)，将已提交的 turn 与 step 状态、助手消息、工具调用与结果以及审批审计事件投影为有界 NDJSON（`MAX_STRING_BYTES = 8 * 1024`、`MAX_EVENT_BYTES = 32 * 1024`、`MAX_DEPTH = 64`），并负责开头的 `session` 事件与终态 `final` 事件，后者完整无截断。字段说明见[运行事件 JSON 参考](../../../docs/subsystems/run-events.zh.md)。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`game-agent.patch.yml`](game-agent.patch.yml) | 叠加 `headless-startup`、`headless-runner`、`system-prompt`、`sandbox-policy` 与禁用行的补丁清单 |
| [`package.json`](package.json) | 声明 `gameAgent.bundle.patch` 并导出 `.` 与 `./startup` |
| [`src/index.ts`](src/index.ts) | `headless-runner` 插件（`Config`、`resolveAgent`、`streamReasoning`、`apply`） |
| [`src/startup.ts`](src/startup.ts) | `headless-startup` 插件，解析 CLI 参数并提供 `ctx.headlessStartup` |
| [`src/json-stream.ts`](src/json-stream.ts) | 基于 `@game-agent/session-run-events` 的 `projectJsonRun` 订阅，并重导出 `boundJsonLine` |
| [`src/runner-internals.ts`](src/runner-internals.ts) | 仅供测试替换的 `stdout`、`stderr` 与 `readStdin` 内部 seam |
| [`src/startup-internals.ts`](src/startup-internals.ts) | 仅供测试替换的 `stdinIsTty` 与 `stdout` 内部 seam |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`packages/bundle/`](../README.zh.md) — Profile 组合包分组概览。
- [`@game-agent/base`](../base/README.zh.md) — `@game-agent/headless` 依赖的底层 80 行核心 bundle。
- [`@game-agent/app-boot`](../../boot/app-boot/README.zh.md) — `PROFILE_TEMPLATES.headless` 模板定义与 bundle 解析。
- [`apps/cli`](../../../apps/cli/README.zh.md) — `--profile headless` 启动器标志与启动失败诊断日志。

-----

<a id="model-experience"></a>
## 模型体验

间接影响：通过 `@game-agent/base` 中的插件及本 bundle 对 `system-prompt` 的覆写（`personaPrefix: "You are a coding agent powered by the {{model}} model."`）作用于模型，并通过 `agent.followup` 提交任务文本并持续排空子 agent 结果直到完全停稳。

#### KV Cache 影响

本 bundle 在轮次间保持固定的单行 `personaPrefix` 并禁用了 `hmr`、`credentials` 与 `authorization`；前缀缓存与上下文压缩由 `@game-agent/system-prompt`、`@game-agent/agent-loop` 与 `@game-agent/compaction-basic` 控制。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制反映了单次运行、无预设托管的 headless 执行模型。

- **依赖 `@game-agent/base`（或等效核心行）**：`@game-agent/headless` 需要 `cmdlineArgs`、`appExit`、`agentDefaultModel`、`agents` 与 `sessions`；缺少基础层或等效提供方会导致激活失败。
- **`--session-id` 会话接管限制**：`resolveAgent` 要求同时存在 `sessionPersistence` 与 `sessionQuery`，拒绝未知标识、进程内正在运行的活跃会话、`subagent` 来源会话及使用 `agentPreset` 的会话，并要求 `header.cwd` 与当前工作目录一致。
- **禁用了交互式凭证库与 HMR**：`game-agent.patch.yml` 禁用了 `hmr`、`credentials` 与 `authorization`，因此模型 API 密钥必须通过进程环境变量或 `.env` 文件提供。
- **单条 NDJSON 事件字节上限**：在 `--json` 模式下，字符串与对象键按 `MAX_STRING_BYTES`（`8192`）截断，非终态事件整行按 `MAX_EVENT_BYTES`（`32768`）截断；若同一 step 中有重试尝试未上报 token 用量，则会省略该 step 的 `usage` 字段。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
