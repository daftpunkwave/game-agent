# `@game-agent/cli`

[English](README.md) | 中文

`apps/cli` 实现了 `game-agent` 命令行可执行程序（`apps/cli/lib/main.js`）。它通过单一入口（`src/main.ts`）同时支持两类调用模式：直接面向游戏运行时的子命令（`tree`、`simulate`、`fleet`、`run`、`sim-server`、`attach`、`help`）以及 `--profile` 内核启动器（`src/launcher.ts`）。

## 概述

你可以使用 `game-agent` 校验或查看 `game-agent.tree/v1` 行为树（behavior tree）、基于内置模拟农场游戏执行确定性加速模拟、管理集群（fleet）档案与灰度发布（rollout）文档、通过 MCP 运行实时 agent（智能体），或从 `$GAME_AGENT_HOME/profiles` 启动按层组合的 kernel（插件内核）profile。请先运行 `pnpm build` 编译，再通过 `pnpm game-agent <args...>` 执行。

## 目录

- [游戏运行时子命令](#game-subcommands)
- [Profile 启动器模式](#profile-launcher-mode)
- [退出码与启动诊断](#exit-codes-and-diagnostics)
- [源码布局](#source-layout)

## 游戏运行时子命令

<a id="game-subcommands"></a>

| 命令 | 用途 | 实现位置 |
|---|---|---|
| `game-agent tree validate <file...>` | 校验行为树 JSON 文件并输出精确到节点路径的错误 | [`src/commands/tree.ts`](src/commands/tree.ts) |
| `game-agent tree outline <file...>` | 打印带节点路径（如 `root/0/1`）的缩进节点大纲 | [`src/commands/tree.ts`](src/commands/tree.ts) |
| `game-agent simulate --tree <file> [options]` | 在手动时钟上针对 `@game-agent/transport-simulated` 运行单个 agent | [`src/commands/simulate.ts`](src/commands/simulate.ts) |
| `game-agent fleet <action> --file <fleet.json> [options]` | 原子执行 `list`、`create`、`release`、`pause`、`resume`、`takeover`、`handback`、`spending`、`publish` 或 `rollout` | [`src/commands/fleet.ts`](src/commands/fleet.ts) |
| `game-agent run --config <agent.json>` | 使用 `GameAgentHost` 与 OpenAI 兼容模型通过 MCP 运行单个 agent | [`src/commands/run.ts`](src/commands/run.ts) |
| `game-agent sim-server [options]` | 在回环端口上通过 MCP 提供多账号模拟游戏；凭据取自 `GAME_AGENT_SIM_SERVICE_KEY` 与可选的 `GAME_AGENT_SIM_CONTROL_KEY` | [`src/commands/sim-server.ts`](src/commands/sim-server.ts) |
| `game-agent attach [<url>] [options]` | 接入运行中的 `--profile host`：跟随会话、发送消息、回答审批；以子进程运行 `@game-agent/client-attach` | [`src/commands/attach.ts`](src/commands/attach.ts) |
| `game-agent help` | 打印 CLI（命令行界面）使用帮助 | [`src/main.ts`](src/main.ts) |

`simulate` 的常用选项包括 `--hours`（默认 `8`）、`--step-minutes`（默认 `1`）、`--upgrade-minutes`（默认 `30`）、`--seed`（默认 `1`）、`--category`、`--tag`、`--trace <out.jsonl>` 与 `--json`。`sim-server` 的选项为 `--port`（默认 `18090`）、`--rate`（每真实毫秒对应的游戏毫秒数，默认 `1`）、`--accounts <file>`、`--data-dir <dir>` 与 `--hidden-view`；参见 [`examples/simulated-game-server`](../../examples/simulated-game-server/README.zh.md)。

## Run 配置

- `game.headers` 将 HTTP 头名称映射到 `{ "env": "VAR", "prefix": "Bearer " }`；值从环境变量读取，绝不写入输出或轨迹。缺少变量时启动失败，错误只指出变量名。请求头会发送到 `game.url`，因此应使用可信的游戏服务端地址。
- `game.resourceConsumingTools` 列出可能消耗资源的动作工具；游戏必须公开所有列出的工具。
- `game.honorsIdempotencyKey` 声明服务端会对 MCP `_meta` 中的键去重；适配器不会自动重试指令。
- `game.maxPagesPerPoll` 限制单次事件轮询读取的页数（默认 `10`）；若仍有后续页，适配器会唤醒 runtime 再执行一步。

## Profile 启动器模式

<a id="profile-launcher-mode"></a>

当首个参数属于 `--profile`、`--from-default-profile`、`--patch`、`--dump-config`、`--dump-default-config`、`--dump-config-schema`、`-V` 或 `--version` 之一时，`src/main.ts` 会按需将调用转交给 `runLauncher`（`src/launcher.ts`）。

```sh
pnpm game-agent --profile headless "summarize this workspace"
pnpm game-agent --profile custom --from-default-profile headless "run task"
pnpm game-agent --profile headless --patch ./extra.yml "run task"
pnpm game-agent --profile headless --dump-config
pnpm game-agent --profile headless --dump-default-config
pnpm game-agent --profile headless --dump-config-schema
```

启动器参数必须放在内部应用参数之前：解析器遇到第一个未识别的 token 时，其后所有参数都会原样放入通过 `@game-agent/cmdline`（`ctx.cmdlineArgs`）透传给应用的 `args` 中，因此 `game-agent --profile headless --help` 会打印 headless 应用自身的帮助信息。

每个 profile 位于 `$GAME_AGENT_HOME/profiles/<name>` 目录下，包含 `package.json`（声明 `gameAgent.profile.bundles`）与用户覆盖补丁 `game-agent.patch.yml`。`@game-agent/app-boot` 内置的模板名称为 `web`、`headless`、`host`、`sdk` 与 `sdk-minimal`。

## 退出码与启动诊断

<a id="exit-codes-and-diagnostics"></a>

- **游戏运行时子命令**：成功返回 `0`；`tree validate` 校验失败返回 `1`；用法错误或 `GameAgentError` 返回 `2`（`main.ts`）。
- **Profile 启动器**：成功或打印 `--help`／`--version` 返回 `0`；参数错误（`parseGameAgentArgs`）或 `StartupError` 返回 `1`。发生启动失败时，`src/startup-diagnostics.ts` 会在 `$GAME_AGENT_HOME/logs/startup-*.log` 下写入仅所有者可读（`0600`）的详细诊断报告，并向 `stderr` 打印报告路径。

## 源码布局

<a id="source-layout"></a>

| 路径 | 职责 |
|---|---|
| [`src/main.ts`](src/main.ts) | 入口分发器，区分游戏子命令与启动器参数 |
| [`src/args.ts`](src/args.ts) | 基于 Commander 解析启动器参数并透传应用参数 |
| [`src/launcher.ts`](src/launcher.ts) | 按需路由 `profile`、`dump-config` 与 `dump-config-schema` 模式 |
| [`src/profile-boot.ts`](src/profile-boot.ts) | Profile 初始化、补丁叠加、`runProfile` 与有界优雅关闭 |
| [`src/dump-config.ts`](src/dump-config.ts) | 在不执行 `!!js` 的前提下输出组合后的配置树 |
| [`src/dump-config-schema.ts`](src/dump-config-schema.ts) | 为组合后的插件配置生成 JSON Schema 2020-12 |
| [`src/process-shutdown.ts`](src/process-shutdown.ts) | 受超时约束的信号驱动上下文释放控制器 |
| [`src/startup-diagnostics.ts`](src/startup-diagnostics.ts) | 在 `$GAME_AGENT_HOME/logs` 下持久化启动失败诊断报告 |
| [`src/io.ts`](src/io.ts) | CLI 错误类型、参数读取辅助函数与 JSON／标准输出封装 |
| [`src/commands/`](src/commands/tree.ts) | `tree`、`simulate`、`fleet`、`run`、`sim-server` 与 `attach` 子命令的具体实现 |
