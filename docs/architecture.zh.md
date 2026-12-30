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

[世界状态](../packages/core/agent-runtime/README.zh.md)合并可见补丁，重新检查字段上限，清除过期或已失效的事实。游戏可以选择保留有限的历史证据。转述、社会关系和早期观测与当前事实分开存放。只有游戏返回匹配的成功证据后，已分配的目标才会推进。

## 4. 出站：校验、配额、记账、抖动、发送

`EgressGateway.dispatch` 在任何指令触及游戏前，先行拒绝未知动作、无效参数以及已耗尽的每日配额。通过校验的指令记入意图账本（`IntentLedger`），经注入随机源生成的抖动（jitter）延迟后发送，并根据回执更新状态。若发送过程抛出异常，该意图将转为 `in-doubt`（状态存疑）：游戏服务端可能已执行也可能未执行，因此绝不标记为失败，也绝不自动重试。

游戏可在动作目录中声明[动作语义](../packages/protocol/contracts/README.zh.md)。网关在扣减配额前和实际发送前检查可见的前置条件与互斥组。成本、效果、预计耗时与完成方式供规划参考，执行结果由游戏确认。

## 5. 意图账本

```text
recorded ─▶ sent ─▶ accepted ─▶ succeeded | failed
   │          │        └─▶ overdue ─▶ (query) accepted | succeeded | failed | unknown | in-doubt
   │          ├─▶ succeeded (completed receipt) | rejected
   │          └─▶ in-doubt ─▶ succeeded | failed | unknown
   └─▶ rejected (cancelled before send)
```

截止时间根据游戏返回的预计结算时间加上 `max(graceMs, graceRatio × expected duration)` 宽限计算。若游戏提供查询能力，超期（overdue）意图通过 `TransportAdapter.queryCommand` 进行对账（reconciliation）。

消耗资源的动作若查询结果未知，指令保持存疑，后续关联事件仍可结算。[恢复流程](subsystems/core.zh.md)在重启后阻止重复发出相同的未结指令。游戏仍负责权威记账和幂等处理。

## 6. agent 侧行为树

- **格式。** 采用 `game-agent.tree/v1` JSON 格式，包含 id 与整数版本号。节点路径（`root/0/2`）用于编辑、追踪与运行时状态定位。
- **校验。** `validateTreeDefinition` 会附带节点路径报告每一个问题，并可依据目录校验条件名称与动作名称。
- **编辑。** `replaceNode`、`insertChild` 与 `removeNode` 返回版本号递增的新定义。各类编辑器（当前为 CLI，后续包括 Web 与桌面端）共用这组操作。
- **执行。** `TreeRunner.tick` 通过 `TreeHost` 轮询异步句柄。`action` 和 `decision` 都会等待已受理指令结算。整批指令结束等待后，至少有一项已确认成功，决策节点才会成功。超期且无查询接口时，节点结束等待，账本保留未决意图以接收迟到的结算。`wakeAt` 返回下次冷却结束时间、时段边界或等待超时时间。
- **任务调度。** [`priority` 节点](subsystems/behavior-tree.zh.md) 每个 tick 检查准入条件，最多并发推进 `maxConcurrent` 个任务。游戏定义条件与优先级。挂起的分支保留执行位置、等待状态和已发送指令。模型轮次在同一个 NPC 会话中串行执行。
- **热替换。** `AgentRuntime.replaceTree` 取消进行中的决策和未发送的指令，重置节点状态和冷却时间。意图账本继续跟踪已发出的指令。

## 7. 有界决策（AI 节点）

`run`、`simulate` 和直接调用 `AgentRuntime` 的程序都使用同一套 `AgentLoop`。每个 NPC 拥有独立的 `Agent` 和 `Session`。`AgentRuntime` 管理游戏连接、网关和行为树。规则运行时无需调用模型。配置了模型后，`decision` 节点每次触发都会在该 NPC 的 agent 上发起一个轮次，调用一次模型。

`DecisionEngine` 组装游戏规则、节点目标、可选的人格设定、裁剪后的观测、近期事件，以及节点允许且已排序的工具。玩家消息单独放在非可信数据分节中。[提案适配器](../packages/core/agent-loop/README.zh.md) 只向 `ModelAdapter` 传递当前决策的输入，排除历史轮次与通用宿主工具。`model-openai-compatible` 连接兼容 OpenAI Chat Completions 的端点。模拟运行使用 `ScriptedModelAdapter`。

提案执行器记录工具调用并结束本轮。`DecisionEngine` 拒绝未提供的工具、非法参数以及超出 `maxProposals` 的调用。`AgentRuntime` 通过 `EgressGateway` 发送校验通过的提案，按 NPC 累计 token 用量，包括缓存命中的输入。

下一轮决策可读取[近期动作反馈](subsystems/decision.zh.md)。回执与状态查询按动作名使用 `visibility.actionResults` 白名单，结算事件使用事件可见性规则。会话中的提案回执仅表示已收到调用。新的执行证据会更新 NPC 的动作记录，无需额外调用模型。

## 8. 组件组合与调度

plugin kernel（插件内核）位于仓库内的 `@game-agent/kernel` 包（同组包含 `schema`、`loader`、`include`、`group`、`timer`、`logger-console` 与 `hmr`）。`GameAgentHost` 是注册为 `ctx.gameAgents` 的 kernel 服务；它启动 agent 运行时并为每个实例分配一个 `AgentScheduler`，行为如下：

- 当运行时报告新事件或异步工作完成时立即步进；
- 否则在行为树的 `wakeAt` 时刻或心跳周期先到者处步进；
- 同一 agent 绝不并发执行两次步进；
- 发生失败时指数退避并将故障记为 `fault` 追踪记录，使单个异常 agent 不会拖垮同进程中的其他 agent。

卸载该插件会停止其启动的全部 agent。宿主每次授权只适用于一个运行时实例。替换时先撤销派发权限，再等待旧调度器结束。

## 9. 集群运维

`@game-agent/fleet` 以纯 JSON 文档保存 agent 档案与已发布的行为树模板：

- **档案（Profiles）** 携带区服（realm）、账号引用、固定行为树版本、人格设定（风险偏好、语言、每日消息预算、目标权重）、每日活动时段窗口以及高级货币消费上限。
- **生命周期** 命令支持：批量创建、暂停、恢复、释放（将账号归还给普通玩家控制）以及人工接管租约（takeover lease）。
- **模板（Templates）** 一旦发布即不可变。灰度发布（rollout）策略默认为固定版本（`pinned`）；选择分阶段灰度（`staged`）时，会基于哈希选定稳定比例的 agent 迁移到新版本，从而避免单次错误编辑波及全体 agent。
- **审计（Audit）。** 每条变更指令都会记录操作人、动作类型、受影响 agent 与详情。

[托管 CLI](../apps/cli/README.zh.md)应用本地版本，通过 `fleet status` 报告最近确认的状态。交给人工控制之前应核对回执。本地控制权依赖可信的共享目录和同一 PID 命名空间。

<a id="10-observability"></a>
## 10. 可观测性

通过[轨迹命令](../apps/cli/README.zh.md)查看单个 NPC 的回放、比较两条时间线，或统计 token 用量、声明的资源成本和已确认的结果。报告单独显示缺失的证据。原始轨迹文件可能含私有数据，需要限制访问。

每一个网关阶段、节点执行结果、模型决策、对账与故障都会生成一条 `TraceRecord`，包含 agent id、类别（`tick`、`intent`、`settlement`、`ingress`、`decision`、`operator`、`fault`）、游戏定义标签（例如 `resource-gain`、`combat`、`spending`）以及结构化详情。Sink 将记录保留在内存中或追加写入 JSON Lines 文件；`filterTrace` 支持按 agent、类别、标签与时间范围筛选。
