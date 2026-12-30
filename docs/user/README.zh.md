# 用户指南

[English](README.md) | 中文

本节面向使用编译后 CLI（命令行界面，`pnpm build` 后执行 `pnpm game-agent <args...>`）运行 **game-agent** 的用户，无需编写 TypeScript 代码。源码结构见 [CLI 总览](../../apps/cli/README.zh.md)，可直接运行的示例见 [示例目录](../../examples/README.zh.md)。

## 前置准备

1. 安装工作区依赖并编译全部包及 `apps/cli`：

```sh
pnpm install
pnpm build
```

2. 在接入游戏服务之前检查 CLI 环境：

```sh
pnpm game-agent help
```

## 校验与查看行为树

使用 `tree validate` 检查 JSON 文件是否符合 `game-agent.tree/v1` schema，使用 `tree outline` 查看节点执行层级与路径（`root/0/1`）：

```sh
pnpm game-agent tree validate examples/simulated-farm/tree.json
pnpm game-agent tree outline examples/simulated-farm/tree.json
```

若文件存在结构或表达式错误，`tree validate` 返回退出码 `1`，并按节点路径逐条输出问题说明。

## 运行确定性模拟

使用 `simulate` 在手动时钟（`ManualClock`，起始于 `2026-01-01T00:00:00Z`）与脚本化占位模型（`ScriptedModelAdapter`）下，针对内置模拟农场（`@game-agent/transport-simulated`）运行单个 agent（智能体）：

```sh
pnpm game-agent simulate --tree examples/simulated-farm/tree.json --hours 8 --step-minutes 5 --category decision,settlement
```

| 参数 | 默认值 | 作用 |
|---|---|---|
| `--tree <file>` | （必填） | 有效的 `game-agent.tree/v1` 行为树（behavior tree）JSON 文件路径 |
| `--hours <n>` | `8` | 模拟持续的总游戏小时数 |
| `--step-minutes <n>` | `1` | 手动时钟每步推进的模拟分钟数（`> 0`） |
| `--upgrade-minutes <n>` | `30` | 模拟农场升级耗时（分钟） |
| `--seed <n>` | `1` | 用于确定性复现的 `SeededRng` 随机种子 |
| `--trace <file>` | （无） | 可选的 JSON Lines 输出文件路径（`JsonlTraceSink`） |
| `--category <list>` | （全部） | 按逗号分隔的 `TraceCategory` 过滤输出 trace 记录 |
| `--tag <list>` | （全部） | 按逗号分隔的标签过滤输出 trace 记录 |
| `--json` | `false` | 输出结构化 JSON `{ summary, trace }` 替代文本行 |

由于时间（`ManualClock`）、随机数（`SeededRng`）与标识生成（`SequentialIds`）均完全确定，相同的参数与行为树每次都会产出完全一致的结果与 trace 记录。

## 接入本地 MCP 游戏

使用 `run --config <file>` 可通过 streamable HTTP 暴露的 MCP 接口接入本地游戏或模组（mod）服务，并搭配 OpenAI 兼容模型端点托管单个 agent：

```sh
MODEL_API_KEY=... pnpm game-agent run --config examples/local-mcp-game/agent.json
```

| 配置字段 | 是否必填 | 作用 |
|---|---|---|
| `agentId` | 是 | 当前运行 agent 实例的唯一标识 |
| `tree` | 未使用 `fleet` 时必填 | 相对于配置文件路径解析的行为树 JSON 文件路径 |
| `visibility` | 是 | 相对于配置文件路径解析的 `VisibilityPolicy` JSON 文件路径 |
| `game.url` | 是 | Streamable-HTTP MCP 服务端点 URL |
| `game.snapshotTool` | 是 | 返回原始游戏状态快照的 MCP 工具名 |
| `game.eventsTool` / `statusTool` | 否 | 可选的增量事件工具名与状态对账工具名 |
| `game.callTimeoutMs` / `canPauseGameTime` | 否 | 工具调用超时（默认 `120000` ms）与是否支持暂停游戏时间（默认 `false`） |
| `model` | 否 | `{ baseUrl, model, apiKeyEnv }`；API 密钥仅从环境变量 `process.env[apiKeyEnv]` 读取 |
| `gameRules` / `persona` | 否 | 游戏规则系统提示词与 agent 人格设定文本 |
| `world` / `profile` | 否 | 可见事实的有效期、记忆和事件失效规则，以及结构化的角色偏好 |
| `goals` / `members` | 否 | 当前 NPC 的任务步骤、依赖和角色分配 |
| `decisionBudget` / `quota.spending` | 否 | 模型调用、token 和预估费用上限，以及游戏货币的每日和累计预算 |
| `fleet` | 否 | `{ file, account, pollMs? }` 持续读取本地 Fleet 文件，获取分配的行为树、档案和控制状态 |
| `checkpoint` | 否 | 相对于本配置文件解析的私有恢复文件。每个游戏账号使用单独的路径。存储和所有权限制见 [CLI 配置](../../apps/cli/README.zh.md) |
| `quota` / `jitter` | 否 | 每日配额（默认 `{ dailyTotal: 1000 }`）与出站抖动窗口（默认 `300`-`2500` ms） |
| `trace` | 否 | 相对于配置文件路径解析的可选 JSON Lines 输出路径 |

trace 记录会流式打印到 `stdout`（并在配置 `trace` 时同步写入文件）。按 `Ctrl+C`（`SIGINT` 或 `SIGTERM`）可触发优雅停机并刷盘输出流。可直接修改的示例配置见 [`examples/local-mcp-game`](../../examples/local-mcp-game/README.zh.md)。

## 通过 MCP 提供模拟游戏服务

使用 `sim-server` 可在回环端口上通过 MCP 托管多账号的 [`@game-agent/simulated-game`](../../packages/transport/simulated-game/README.zh.md)，让外部 `game-agent run` 进程在加速时钟下参与对局：

```sh
GAME_AGENT_SIM_SERVICE_KEY=0123456789abcdef pnpm game-agent sim-server --port 18090 --rate 60
```

| 参数 | 默认值 | 作用 |
|---|---|---|
| `--port <n>` | `18090` | 回环监听端口（`0` 表示分配临时端口） |
| `--rate <n>` | `1` | 每真实毫秒对应的游戏毫秒数 |
| `--accounts <file>` | （内置默认） | JSON 账号目录文件路径 |
| `--data-dir <dir>` | （仅内存） | 按账号原子写入持久化数据的目录 |
| `--hidden-view` | `false` | 在快照中暴露未列在白名单的 `intel` 视图以验证可见性裁剪 |

必须设置至少 16 个字符的 `GAME_AGENT_SIM_SERVICE_KEY`，可选的 `GAME_AGENT_SIM_CONTROL_KEY` 用于保护 `/control/clock`。多 agent 配置示例见 [`examples/simulated-game-server`](../../examples/simulated-game-server/README.zh.md)。

## 管理 agent 集群

使用 `fleet <action> --file <fleet.json>` 可对 agent 集群（fleet）池、人工接管租约、消费上限、带版本的行为树模板及灰度发布执行原子化管理：

```sh
pnpm game-agent fleet create --file fleet.json --region na --server s1 --account acc-1 --template farm@1 --count 2 --daily-limit 50
pnpm game-agent fleet list --file fleet.json --status active
pnpm game-agent fleet publish --file fleet.json --tree examples/simulated-farm/tree.json
pnpm game-agent fleet rollout --file fleet.json --template simulated-farm --target-version 2 --percent 25
```

| 子命令 | 必填参数 | 行为 |
|---|---|---|
| `list` | `--file` | 按 `--region`、`--server`、`--status` 过滤 agent，可选 `--json` 输出 |
| `create` | `--file`、`--region`、`--server`、`--account`、`--template <id@v>` | 创建 `--count` 个 agent，可选 `--name-prefix`、`--risk`、`--language`、`--active`、`--daily-limit`、`--total-limit` |
| `release` / `pause` / `resume` | `--file`、`--agents <ids>` | 按逗号分隔的 agent 列表释放或切换活跃状态 |
| `takeover` / `handback` | `--file`、`--agent <id>` | 为单个 agent 申请或归还运维接管租约 |
| `spending` | `--file`、`--agents <ids>` | 调整 `--daily-limit` 与/或 `--total-limit` |
| `publish` | `--file`、`--tree <file>` | 校验并将行为树文件发布为不可变模板版本 |
| `rollout` | `--file`、`--template <id>`、`--pinned` 或 `--target-version <v> --percent <n>` | 对使用该模板的 agent 锁定版本或按比例灰度发布 |

每个写操作子命令都会追加一条审计日志（`--operator` 默认取当前系统用户名）并以原子写入方式保存 `<fleet.json>`。

## 启动与检查 kernel profile

将启动器参数（`--profile`、`--from-default-profile`、`--patch`、`--dump-config`、`--dump-default-config`、`--dump-config-schema`、`--version`）作为 CLI 的**首个**参数传入，即可启动存储在 `$GAME_AGENT_HOME/profiles/<name>` 下的有序 kernel（插件内核）profile：

```sh
pnpm game-agent --profile headless "inspect workspace"
pnpm game-agent --profile custom --from-default-profile headless "run task"
pnpm game-agent --profile host --port 3080
pnpm game-agent --profile web
pnpm game-agent --profile headless --dump-config
pnpm game-agent --profile headless --dump-default-config
pnpm game-agent --profile headless --dump-config-schema
```

`@game-agent/app-boot` 内置的 profile 模板包括 `headless`（一次性 CLI 任务，加 `--json` 可输出 NDJSON 运行事件）、`host`（[`@game-agent/host-app`](../../packages/bundle/host-app/README.zh.md) 无浏览器 UI 的常驻回环宿主）、`web`（[`@game-agent/web-app`](../../packages/bundle/web-app/README.zh.md) 在 `127.0.0.1:3080` 提供浏览器 UI 并默认自动打开，加 `--no-open` 可关闭自动打开）、`sdk` 与 `sdk-minimal`。位于启动器参数之后的其余词元会原封不动透传给 `@game-agent/cmdline`（`ctx.cmdlineArgs`）。若 profile 启动失败，启动器会在 `$GAME_AGENT_HOME/logs/startup-*.log` 写入权限为 `0600` 的私密诊断报告，并向 `stderr` 打印其路径。

## 接入运行中的宿主

使用 `attach`（[`@game-agent/client-attach`](../../packages/client/attach/README.zh.md)）可从终端接入运行中的 `--profile host`（或 `--profile web`），跟随指定会话、发送提示词并回答审批与提问。可用 `pnpm game-agent --profile host --port 3080` 启动宿主；它会打印接入 URL，并将其写入 `$GAME_AGENT_HOME/attach/host.url`。未传入位置参数 `<url>` 时，`attach` 会依次读取 `GAME_AGENT_ATTACH_URL` 或 `$GAME_AGENT_HOME/attach/<profile>.url`（`--profile` 默认为 `host`）：

```sh
pnpm game-agent attach --list
pnpm game-agent attach --new
pnpm game-agent attach --last
pnpm game-agent attach --session <id> --json --exit-on-idle
```

通过 `--session <id>`、`--last` 或 `--new` 选择目标会话。`--last` 只考虑非 subagent 会话，并按最近的 `updatedAt` 从新到旧排序，再选择第一个非空、Agent 可用且格式为当前版本的会话。空会话、Agent 不可用或需要迁移格式的会话都会跳过；文本形式的 `--list` 会标注这些状态并在有标题时显示标题，`--list --json` 则返回完整摘要。传入 `--no-answer` 可仅作只读观察而不认领转发的审批或提问，传入 `--reconnect-timeout <s>`（默认 `60`）可限制断线重连等待时长。在交互模式下，直接输入文本可排队发送消息，也可使用 `/steer <text>`、`/cancel`、`y <ref>` / `n <ref>`、`a <ref> <answer>`、`/pending` 与 `/detach`（断开后宿主与会话仍继续运行）。

两个命令都会逐行输出 JSON 运行事件；attach 还会输出会话、用户消息、连接状态、审批、提问与错误事件。字段和截断行为见[运行事件 JSON 参考](../subsystems/run-events.zh.md)。脚本可用 `--exit-on-idle` 在已提交 turn 结束后退出。退出码：0 表示完成或断开，1 表示等待的 turn 未完成或客户端失败，2 表示用法错误，3 表示宿主不可达或令牌被拒，4 表示会话不存在或 `--last` 没有符合条件的会话，5 表示重连超时。
