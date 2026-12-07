# 架构文档

[English](architecture.md) | 中文

本文档描述本仓库中当前实现的 game-agent 各层之间的约定。包级具体细节位于各个包的 README 与源码文件头中；完整包索引见 [packages/README.zh.md](../packages/README.zh.md)。

## 1. agent 是无头游戏客户端

agent（智能体）持有游戏连接的方式与真人玩家的客户端相同：发送指令、接收服务端主动推送的事件，并读取玩家能够打开的界面信息。它不渲染任何画面。agent 对世界的一切感知都通过单一入站网关进入，所有动作都通过单一出站网关发出。

```text
TransportAdapter ──raw events──▶ IngressGateway ──AgentEvent──▶ EventInbox ──▶ TreeRunner / DecisionEngine
TransportAdapter ◀──GameIntent── EgressGateway ◀──ProposedCommand── TreeRunner (action) / DecisionEngine (proposal)
```

## 2. 传输适配器

`TransportAdapter`（位于 `@game-agent/contracts`）是连接游戏的唯一端口。它显式声明自身能力，而非隐藏差异：

| 能力字段 | 含义 | 运行时影响 |
|---|---|---|
| `honorsIdempotencyKey` | 服务端按幂等键对指令去重 | MCP 适配器会发送该键；指令不会自动重试 |
| `deliversEvents` | 服务端主动事件可抵达适配器 | 不支持时，agent 仅通过快照与指令状态查询获取变化 |
| `canPauseGameTime` | agent 决策期间可暂停游戏时钟 | 仅限本地模组；在线游戏必须依靠规则层应对时敏反应 |

已实现的适配器：

- `transport-mcp` 将 MCP 工具映射为游戏动作。指令回执遵循结构化内容约定（`receipt: accepted | rejected | completed`、`correlationId`、`expectedSettleAt`）。事件流为可选能力，通过配置的事件工具配合游标拉取；状态查询通过配置的状态工具执行。事件投递不依赖 MCP 服务器通知，因为通知不携带负载且断流后不会重投。
- `transport-simulated` 是一个进程内小型模拟游戏，用于测试与加速模拟。它包含一个隐藏的 `intel` 视图，可见性策略必须将其裁剪移除。

### 通过 MCP 提供游戏

`mcp-game-server` 是同一套约定的服务端一侧。游戏实现与协议无关的 `GameService` 端口（动作、可带幂等键的指令、快照、游标之后的事件、指令状态）；绑定层为每个 HTTP 请求服务一个已认证账号。除保留的 `get_state`、`poll_events` 与 `command_status` 外，列出的每个工具都是一个动作。每个请求新建一个无状态 MCP 服务实例，因此客户端重连不需要服务端会话，发送上次的事件游标即可续读。MCP 传输适配器会将 `GameIntent.idempotencyKey` 放入 `_meta["game-agent/idempotencyKey"]`；只有为确实会去重的游戏配置后，才会声明服务端支持。

`simulated-game-server`（`game-agent sim-server`）以这种方式在回环端口上提供与协议无关的 `simulated-game`，所以 `game-agent run --config examples/simulated-game-server/agent.json` 无需改代码即可游玩：

| 接口 | 路径 | 凭据 |
|---|---|---|
| 单个账号的 MCP | `POST /accounts/{accountId}/mcp` | 服务凭据 |
| 账号目录 | `GET /service/accounts` | 服务凭据 |
| 账号数据（记忆、人格、skill） | `GET /service/accounts/{id}/data`、`GET\|PUT\|DELETE /service/accounts/{id}/data/{namespace}/{key}` | 服务凭据 |
| 时钟（倍率、暂停、单步） | `GET\|POST /control/clock` | 控制凭据（可选） |

- **账号。** 账号目录归服务端所有；agent 只持有服务凭据，通过环境变量驱动的 `game.headers` 项发送 `Authorization: Bearer` 请求头，或由不支持请求头的客户端以 `?key=` 发送。回执、事件、快照与状态都注明账号，一个账号的关联 id 在另一个账号下读作 `unknown`。
- **时间。** 游戏时间在服务端时钟之上按可配置倍率运行，可以暂停与单步推进。回执与事件按共享时钟报告时间（游戏时间放在 `gameTime` 字段），因此不知道游戏在加速的 agent 也能算出正确的截止时间。
- **可见性。** 快照只含玩家看得到的内容；来袭强度只给粗略档位。`--hidden-view` 额外提供明确标注的 `intel` 视图，用于测试可选裁剪。聊天文本只出现在 `playerText` 中，绝不进入事件字段。
- **账号数据。** 每条带修订号；`expectedRevision` 使写入成为比较并设置（0 表示“必须不存在”）。数据存在内存中，或在使用 `--data-dir` 时每个账号一个原子替换的文件。

## 3. 入站：结算、裁剪、标记、入箱

`IngressGateway.accept` 按固定顺序执行四个阶段：

1. **结算（Settle）。** `IntentLedger.settleFromEvent` 仅按服务端颁发的关联 id 将原始事件匹配到已受理意图。未匹配到的事件作为外部事实进入，包括人类运维人员（operator）在接管租约（takeover lease）期间操作产生的结果。
2. **裁剪（Crop）。** `cropFields` 应用可见性策略：字段白名单过滤、数值粗化（`bucket`、`bands`、`significant`），然后应用体积预算。未列入白名单的视图与事件类型会被整体移除。固定顺序确保成本体积限制绝不会在正确性判定字段可见之前删掉字段。
3. **标记（Tag）。** 玩家撰写的文本转换为携带启发式标记（例如 `claims-authority` 与 `requests-assets`）的 `UntrustedText`。这些标记作为规则节点的输入（例如拦截资源转移），而非独立安全边界。
4. **入箱（Store）。** 事件以单调游标进入 agent 的 `EventInbox`；按事件 id 去重并记录溢出次数。

`IngressGateway.observe` 以相同方式裁剪状态快照。运行时会将裁剪后的字段以 `<view>.<field>` 形式镜像写入 blackboard（黑板），确保规则节点与模型读取同一份玩家可见世界。

## 4. 出站：校验、配额、记账、抖动、发送

`EgressGateway.dispatch` 在任何指令触及游戏前，先行拒绝未知动作、无效参数以及已耗尽的每日配额。通过校验的指令记入意图账本（`IntentLedger`），经注入随机源生成的抖动（jitter）延迟后发送，并根据回执更新状态。若发送过程抛出异常，该意图将转为 `in-doubt`（状态存疑）：游戏服务端可能已执行也可能未执行，因此绝不标记为失败，也绝不自动重试。

## 5. 意图账本

```text
recorded ─▶ sent ─▶ accepted ─▶ succeeded | failed
   │          │        └─▶ overdue ─▶ (query) accepted | succeeded | failed | unknown
   │          ├─▶ succeeded (completed receipt) | rejected
   │          └─▶ in-doubt ─▶ succeeded | failed | unknown
   └─▶ rejected (cancelled before send)
```

截止时间根据游戏返回的预计结算时间加上 `max(graceMs, graceRatio × expected duration)` 宽限计算。若游戏提供查询能力，超期（overdue）意图通过 `TransportAdapter.queryCommand` 进行对账（reconciliation）。

## 6. agent 侧行为树

- **格式。** 采用 `game-agent.tree/v1` JSON 格式，包含 id 与整数版本号。节点路径（`root/0/2`）用于编辑、追踪与运行时状态定位。
- **校验。** `validateTreeDefinition` 会附带节点路径报告每一个问题，并可依据目录校验条件名称与动作名称。
- **编辑。** `replaceNode`、`insertChild` 与 `removeNode` 返回版本号递增的新定义。各类编辑器（当前为 CLI，后续包括 Web 与桌面端）共用这组操作。
- **执行。** `TreeRunner.tick` 是同步执行的。动作节点与决策节点通过 `TreeHost` 启动异步工作并按句柄轮询，因此现在受理、四十分钟后才结算的指令会令对应节点全程保持 `running` 状态。`wakeAt` 返回下一次由定时器驱动的状态变更时间（冷却时间、时段边界、等待超时），使调度器无需忙轮询。
- **热替换。** `AgentRuntime.replaceTree` 可将新行为树热替换进运行中的 agent；节点状态与冷却时间会重置，但已发出的指令仍继续由意图账本跟踪。

## 7. 有界决策（AI 节点）

`decision` 节点单次调用 `DecisionEngine.decide`，传入内容包括：固定的系统前缀（基础规则加游戏规则，保持稳定以利于前缀缓存）、按名称排序的节点限定工具列表、裁剪后的状态观测、近期收件箱事件，以及位于独立「非可信数据」分节中的玩家消息。模型返回的工具调用属于提案（proposal）：引擎会拒绝未提供的工具、非法参数以及超出 `maxProposals` 的调用；通过校验的提案与其他指令一样经由出站网关发送。包含缓存命中在内的 token 用量按 agent 累计统计。

`ModelAdapter` 是连接模型提供方的唯一端口。`model-openai-compatible` 为任意兼容 OpenAI Chat Completions 的端点实现了该端口；`ScriptedModelAdapter` 服务于测试与模拟运行。

## 8. 组件组合与调度

plugin kernel（插件内核）位于仓库内的 `@game-agent/kernel` 包（同组包含 `schema`、`loader`、`include`、`group`、`timer`、`logger-console` 与 `hmr`）。`GameAgentHost` 是注册为 `ctx.gameAgents` 的 kernel 服务；它启动 agent 运行时并为每个实例分配一个 `AgentScheduler`，行为如下：

- 当运行时报告新事件或异步工作完成时立即步进；
- 否则在行为树的 `wakeAt` 时刻或心跳周期先到者处步进；
- 同一 agent 绝不并发执行两次步进；
- 发生失败时指数退避并将故障记为 `fault` 追踪记录，使单个异常 agent 不会拖垮同进程中的其他 agent。

卸载该插件会停止其启动的全部 agent。

## 9. 集群运维

`@game-agent/fleet` 以纯 JSON 文档保存 agent 档案与已发布的行为树模板：

- **档案（Profiles）** 携带区服（realm）、账号引用、固定行为树版本、人格设定（风险偏好、语言、每日消息预算、目标权重）、每日活动时段窗口以及高级货币消费上限。
- **生命周期** 命令支持：批量创建、暂停、恢复、释放（将账号归还给普通玩家控制）以及人工接管租约（takeover lease）。
- **模板（Templates）** 一旦发布即不可变。灰度发布（rollout）策略默认为固定版本（`pinned`）；选择分阶段灰度（`staged`）时，会基于哈希选定稳定比例的 agent 迁移到新版本，从而避免单次错误编辑波及全体 agent。
- **审计（Audit）。** 每条变更指令都会记录操作人、动作类型、受影响 agent 与详情。

<a id="10-observability"></a>
## 10. 可观测性

每一个网关阶段、节点执行结果、模型决策、对账与故障都会生成一条 `TraceRecord`，包含 agent id、类别（`tick`、`intent`、`settlement`、`ingress`、`decision`、`operator`、`fault`）、游戏定义标签（例如 `resource-gain`、`combat`、`spending`）以及结构化详情。Sink 将记录保留在内存中或追加写入 JSON Lines 文件；`filterTrace` 支持按 agent、类别、标签与时间范围筛选。
