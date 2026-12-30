# `@game-agent/cli`

[English](README.md) | 中文

`apps/cli` 实现了 `game-agent` 命令行可执行程序（`apps/cli/lib/main.js`）。它通过单一入口（`src/main.ts`）同时支持两类调用模式：直接面向游戏运行时的子命令（`tree`、`simulate`、`trace`、`fleet`、`run`、`sim-server`、`attach`、`help`）以及 `--profile` 内核启动器（`src/launcher.ts`）。

## 概述

你可以使用 `game-agent` 校验或查看 `game-agent.tree/v1` 行为树（behavior tree）、基于内置模拟农场游戏执行确定性加速模拟、管理集群（fleet）档案与灰度发布（rollout）文档、通过 MCP 运行实时 agent（智能体），或从 `$GAME_AGENT_HOME/profiles` 启动按层组合的 kernel（插件内核）profile。请先运行 `pnpm build` 编译，再通过 `pnpm game-agent <args...>` 执行。

## 目录

- [游戏运行时子命令](#game-subcommands)
- [回放单个 NPC 的追踪记录](#trace-replay)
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
| `game-agent trace <action> --file <run.jsonl> --agent <id> [options]` | 使用 `replay`、`report` 或 `diff` 查看和对比单个 NPC 的追踪记录 | [`src/commands/trace.ts`](src/commands/trace.ts) |
| `game-agent fleet <action> --file <fleet.json> [options]` | 原子执行 `list`、`create`、`release`、`pause`、`resume`、`takeover`、`handback`、`spending`、`publish` 或 `rollout` | [`src/commands/fleet.ts`](src/commands/fleet.ts) |
| `game-agent run --config <agent.json>` | 使用 `GameAgentHost` 与 OpenAI 兼容模型通过 MCP 运行单个 agent | [`src/commands/run.ts`](src/commands/run.ts) |
| `game-agent sim-server [options]` | 在回环端口上通过 MCP 提供多账号模拟游戏；凭据取自 `GAME_AGENT_SIM_SERVICE_KEY` 与可选的 `GAME_AGENT_SIM_CONTROL_KEY` | [`src/commands/sim-server.ts`](src/commands/sim-server.ts) |
| `game-agent attach [<url>] [options]` | 接入运行中的 `--profile host`：跟随会话、发送消息、回答审批；以子进程运行 `@game-agent/client-attach` | [`src/commands/attach.ts`](src/commands/attach.ts) |
| `game-agent help` | 打印 CLI（命令行界面）使用帮助 | [`src/main.ts`](src/main.ts) |

`simulate` 的常用选项包括 `--hours`（默认 `8`）、`--step-minutes`（默认 `1`）、`--upgrade-minutes`（默认 `30`）、`--seed`（默认 `1`）、`--category`、`--tag`、`--trace <out.jsonl>` 与 `--json`。`sim-server` 的选项为 `--port`（默认 `18090`）、`--rate`（每真实毫秒对应的游戏毫秒数，默认 `1`）、`--accounts <file>`、`--data-dir <dir>` 与 `--hidden-view`；参见 [`examples/simulated-game-server`](../../examples/simulated-game-server/README.zh.md)。

## 回放单个 NPC 的追踪记录

<a id="trace-replay"></a>

用 `simulate --trace` 或 `run` 配置中的 `trace` 写入 JSONL。每次运行使用一个新文件，避免追加记录混在一起。模拟命令使用 `sim-agent`。实际运行时选用配置中的 `agentId`。

```sh
pnpm game-agent simulate --tree examples/simulated-farm/tree.json --trace baseline.jsonl
pnpm game-agent trace replay --file baseline.jsonl --agent sim-agent
pnpm game-agent trace report --file baseline.jsonl --agent sim-agent --json
pnpm game-agent simulate --tree examples/simulated-farm/tree.json --upgrade-minutes 10 --trace candidate.jsonl
pnpm game-agent trace diff --file baseline.jsonl --against candidate.jsonl --agent sim-agent
```

`replay` 按时间显示投影后的事件。`report` 汇总决策与抢占响应延迟、模型用量、指令结算、目标履约率和声明成本，单独列出缺失或存疑的证据。`diff` 对比两条时间线，包括时间戳，显示首处差异及从零开始的索引。三者均支持 `--json`，只读取本地文件，不会再次执行动作。指标定义见 [`@game-agent/trace`](../../packages/telemetry/trace/README.zh.md)。

每个文件上限为 16 MiB、100,000 条记录，单行最多 256 KiB。空行会跳过。无效行会报告行号，不会回显内容。回放排除玩家正文、参数和模型解释，仍会显示标识符。请妥善保管原始追踪文件。

## Run 配置

- `game.headers` 将 HTTP 头名称映射到 `{ "env": "VAR", "prefix": "Bearer " }`；值从环境变量读取，绝不写入输出或轨迹。缺少变量时启动失败，错误只指出变量名。请求头会发送到 `game.url`，因此应使用可信的游戏服务端地址。
- `game.resourceConsumingTools` 列出可能消耗资源的动作工具；游戏必须公开所有列出的工具。
- `game.honorsIdempotencyKey` 声明服务端会对 MCP `_meta` 中的键去重；适配器不会自动重试指令。
- `game.maxPagesPerPoll` 限制单次事件轮询读取的页数（默认 `10`）；若仍有后续页，适配器会唤醒 runtime 再执行一步。
- `world.fields` 用 `{ view, field, ttlMs?, rememberMs?, invalidateOn? }` 规则管理可见事实。有效期和记忆保留期以正整数毫秒表示。`invalidateOn` 列出使事实失效的事件类型。`world.historyLimit` 限制历史条数（默认 `32`）。
- `profile` 提供 `risk`、`language`、`messagesPerDay` 和可选的目标权重表 `goals`，权重为非负数。`decisionBudget` 可用非负整数配置 `dailyCalls`、`dailyTokens`、`minIntervalMs` 和 `maxConcurrent`。可选的 `path` 将限制应用于指定子树（如 `root/0`）。用 `pricing: { inputPerMillion, outputPerMillion, dailyCost }` 设置预估费用上限。
- token 和费用限额在下一次请求前检查已报告的用量。单次请求仍可能越过阈值。若缺少用量，按用量计费的预算会暂停后续请求，直到下一个 UTC 自然日。这类预算默认并发数为一，规则分支仍可运行。
- 将 `retainedTurns` 设为正整数，可限制新建的内存 NPC 会话保留的已结束轮数。省略时保留完整会话日志。运行时检查点独立保存游戏证据，不受该窗口影响。
- 顶层 `messageActions` 是非空且无重复的动作名列表，例如 `["chat", "mail"]`。使用本地或集群档案时，这些动作共享 `profile.messagesPerDay` 限额。未配置该列表时，运行时不会根据名称或标签推断哪些动作发送消息。
- 顶层 `goals` 列出任务，每项包含 `id`、`owner`、`title`、`horizon`（`short`、`medium` 或 `long`）和依次执行的 `steps`，每步为 `{ action, args }`。可选的 `dependsOn` 列出前置任务 ID。`members` 列出 `{ agentId, role }`，默认仅包含当前 agent，角色为 `member`。此命令只运行一个 NPC，其前置任务必须属于该 NPC。协调多个 NPC 的宿主可以注入共享的 `GoalBoard`。
- `quota.dailyTotal` 限制每日动作总次数。`quota.dailyPerAction` 将动作名映射到各自的次数上限。`quota.dailyGroups` 用 `{ actions, limit }` 列表设置[每日共享配额](../../packages/protocol/gateway/README.zh.md)。上限必须是非负安全整数。执行动作前，所有适用的配额都必须有余量。
- `quota.spending` 通过 `{ currency, dailyLimit, totalLimit }` 限制动作声明的资源开销。启用后，消耗资源的动作必须声明成本。
- `fleet: { file, account, pollMs? }` 持续读取本地 Fleet 文件，路径相对于配置文件解析。Fleet 提供的行为树和档案优先于本地配置。游戏认证账号必须与 `account` 一致。轮询间隔默认为 `1000` 毫秒，接受 `100` 至 `60000` 之间的整数。用 `game-agent fleet status --file <file> --agent <id>` 查询生效回执。

设置 `"checkpoint": "private/agent.json"` 可从私有文件恢复运行，路径相对于配置文件解析。每个游戏账号应使用独立的 agent ID 和文件。文件将 ID 与 MCP 的源、路径及可选 Fleet 账号的指纹绑定。请求头、凭据和 URL 参数不会写入文件。如果由认证信息或查询参数选择账号，操作方必须保持账号绑定稳定。保存的账本、事件和裁剪后的历史都应视为玩家私有数据。

CLI 在运行期间持有独占写锁，原子替换文件。每次启动都会生成新的锁标识。失去写锁的旧实例无法覆盖新实例的检查点或删除其写锁。进程退出后，下次运行可以回收遗留锁。请在同一主机和 PID 命名空间内使用。原子替换无法保证突然断电时的数据持久性。未配置 `checkpoint` 时，新进程从空白运行状态开始。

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

- **游戏运行时子命令** 成功返回 `0`，`tree validate` 校验失败或 `trace diff` 发现差异返回 `1`，用法错误或 `GameAgentError` 返回 `2`（`main.ts`）。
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
| [`src/commands/`](src/commands/tree.ts) | `tree`、`simulate`、`trace`、`fleet`、`run`、`sim-server` 与 `attach` 子命令的具体实现 |
