# Terminology

本表约定 **game-agent** 仓库的中英术语统一译法。

**通用规则：**
- 「中文」列为中文译文正文中的默认用词。若该列为英文，则在中文译文正文中保留英文，不强行意译。
- 首次出现按「首次出现」列书写（带括号注释）；后续出现只写括号前的部分，不再重复括注。
- 「不要译作」列为严格禁止的译法。
- 如果某术语已经作为另一个术语的组成部分被括注过（如 `agent loop（智能体循环）` 已包含 `agent` 的括注），该术语后续单独出现时无需再次括注。

## 缩写类（中英文文本中均使用缩写）

| English | 中文 | 首次出现 | 不要译作 | 备注 |
|---|---|---|---|---|
| AI | AI | AI（人工智能） | | |
| API | API | | | |
| CI | CI | | | |
| CLI | CLI | CLI（命令行界面） | | |
| DAG | DAG | DAG（有向无环图） | | |
| HMR | HMR | HMR（热模块替换） | | |
| HTTP | HTTP | | | |
| JSON | JSON | | | |
| JSON Schema | JSON Schema | | | |
| JSONL | JSONL | | | |
| KV Cache | KV Cache | | | 专有技术名称，保持大小写与空格 |
| LLM | LLM | LLM（大语言模型） | | |
| MCP | MCP | | | |
| PR | PR | PR（Pull Request） | | |
| PTC | PTC | PTC（程序化工具调用） | | |
| RPC | RPC | | | |
| SDK | SDK | | | |
| SSE | SSE | SSE（Server-Sent Events） | | |
| TUI | TUI | TUI（终端用户界面） | | |
| UUID | UUID | | | |
| WebSocket | WebSocket | | | |

## 英文类（中英文文本中均保留英文）

| English | 中文 | 首次出现 | 不要译作 | 备注 |
|---|---|---|---|---|
| agent | agent | agent（智能体） | 代理 | 面向模型的代理客户端或运行实例；在 UI 文案中可按产品需要写作「智能体」 |
| agent loop | agent loop | agent loop（智能体循环） | | |
| blackboard | blackboard | blackboard（黑板） | | 行为树与决策引擎共享的裁剪后可见状态存储 |
| bundle | bundle | | | 声明 `gameAgent.bundle.patch` 的可组合配置补丁包；泛指“包集合”时可用「组合包」 |
| cooldown | cooldown | | | 行为树装饰器节点类型；中文描述机制时可写「冷却时间」 |
| dispose | dispose | dispose（资源释放） | | |
| doc-sync | doc-sync | doc-sync（文档同步门禁） | | |
| fiber | fiber | | | kernel 插件实例的生命周期载体 |
| fixture | fixture | fixture（测试前置数据） | | |
| fork | fork | | | |
| harness | harness | | | |
| in-doubt | in-doubt | `in-doubt`（状态存疑） | 失败 | 指令已发往传输层但发送过程抛错、无法确认服务端是否执行的状态 |
| kernel | kernel | kernel（插件内核） | | 指 `@game-agent/kernel` 组及其微内核运行时 |
| lint | lint | | | |
| loader | loader | | | |
| manifest | manifest | manifest（元数据清单） | | |
| mock | mock | | | 指测试替身 |
| monorepo | monorepo | | | |
| profile | profile | | | `$GAME_AGENT_HOME/profiles/<name>` 下的可启动配置实例 |
| schema | schema | | | |
| seam | seam | | 接缝 | 由 Service Definition、Service Provider、Consumer 组成的可替换能力整体；正文保留英文 |
| Service Definition | Service Definition | | | 能力 seam 中的服务定义角色 |
| Service Provider | Service Provider | | Service provider | 能力 seam 中的服务提供方角色 |
| skill | skill | skill（技能） | | |
| spill | spill | | | 工具输出超限落盘机制；组合词写 `spill 文件`、`spill 路径` |
| spawn | spawn | | | |
| stale | stale | | 过期 | 指记录或产物相对当前源码已不同步；`expired` 才译「过期」 |
| subagent | subagent | | 子代理 | 文档正文保留英文；UI 文案可译「子智能体」 |
| token | token | | 令牌 | 模型计费与上下文词元保留英文；认证场景的 `token` 译为「令牌」 |
| transcript | transcript | transcript（文本记录） | | |
| Typert | Typert | | TypeRT、typeRT、Type RT | `@game-agent/typert-*` 类型反射与 Remote 元数据系统 |
| waterfall | waterfall | waterfall（瀑布式事件） | | |
| worktree | worktree | | | Git 工作树概念 |
| Zstandard | Zstandard | | | RFC 8878 压缩格式；代码值保持 `zstd` |

## 双语类（中英文文本各自使用对应语言）

| English | 中文 | 首次出现 | 不要译作 | 备注 |
|---|---|---|---|---|
| accepted | 已受理 | | | 指令回执表示服务端已接收并入队，尚未结算 |
| action | 动作 | | | 行为树中的 `action` 叶子节点或游戏指令动作 |
| adapter | 适配器 | | | |
| append-only | 仅追加 | | | |
| artifact | 产物 | | 制品 | |
| audit log | 审计日志 | | | |
| backend | 后端 | | | |
| background job | 后台任务 | | | |
| behavior tree | 行为树 | 行为树（behavior tree） | | `game-agent.tree/v1` 驱动的 agent 侧规则树 |
| capability | 能力 | | | |
| capability seam | 能力 seam | | 能力接缝 | |
| checkpoint | 检查点 | | | |
| chunk | 分片 | | | |
| cognition package | 认知包 | | | 受边界门禁限制、禁止直接 Node I/O 的包（`behavior-tree`、`decision`、`agent-runtime`） |
| compaction | 压缩 | 压缩（compaction） | | |
| composition bundle | 组合包 | | | |
| condition | 条件 | | | 行为树条件叶子节点 |
| config | 配置 | | | |
| consumer | 消费方 | | 消费者 | |
| contract | 约定 | | | |
| controller | 控制器 | | | |
| cookbook | 实操手册 | 实操手册（cookbook） | | 文档分类名称 |
| correlation id | 关联 id | | | 服务端颁发的指令关联标识，用于事件结算匹配 |
| counterpart | 对侧文件 | | 对应物、配对物 | 双语配对语境 |
| crash recovery | 崩溃恢复 | | | |
| cursor | 游标 | | | `EventInbox` 用于增量消费和去重的单调序号或偏移 |
| decision node | 决策节点 | | | 行为树中调用有界 AI 模型的 `decision` 节点 |
| decorator | 装饰器 | | | 行为树中的单子节点修饰节点（`inverter`、`cooldown`、`schedule`） |
| deterministic | 确定性 | | | |
| egress gateway | 出站网关 | | | 单一出口网关 `EgressGateway`：校验、配额、记账、抖动、发送 |
| engine | 引擎 | | | |
| event inbox | 事件收件箱 | | | `EventInbox`，带单调游标与溢出统计的入站事件缓冲 |
| executor | 执行器 | | | |
| extension point | 扩展点 | | | |
| fail-fast | 快速失败 | | | |
| fenced code block | 围栏代码块 | | | |
| fleet | 集群 | 集群（fleet） | 舰队 | `@game-agent/fleet` 管理的批量 agent 档案、模板与发布集合 |
| gateway | 网关 | | | |
| handle | 句柄 | | | |
| headless game client | 无头游戏客户端 | | | 不渲染画面、通过游戏协议接口运行的游戏客户端 |
| heartbeat | 心跳 | | | 调度器在无新事件与定时器时触发的保底唤醒周期 |
| idempotency key | 幂等键 | | | |
| implementation | 实现 | | | |
| ingress gateway | 入站网关 | | | 单一入口网关 `IngressGateway`：结算、裁剪、标记、入箱 |
| injection | 注入 | | | |
| intent ledger | 意图账本 | | | `IntentLedger`，跟踪指令从记录到结算全生命周期的状态账本 |
| interface | 接口 | | | |
| jitter | 抖动 | | | 出站发送前的随机延迟，由注入的 `Rng` 生成 |
| language switcher | 语言切换行 | | | 双语文档 H1 标题后的互链行 |
| lifecycle | 生命周期 | | | |
| merge | 合并 | | | |
| message | 消息 | | | |
| mod | 模组 | | | 游戏本地模组 |
| model adapter | 模型适配器 | | | 实现 `ModelAdapter` 端口的模型接入层 |
| module | 模块 | | | |
| observation | 观测 | | | 经三段式裁剪后的玩家可见游戏状态快照 |
| operator | 运维人员 | | 操作员 | 集群操作接口中的人工操作方（如接管租约、发布模板） |
| overdue | 超期 | | 过期 | 超过预计结算时间加宽限期仍未收到终态结果的指令状态 |
| package | 包 | | | |
| pairing | 配对 | | | |
| peer dependency | 对等依赖 | 对等依赖（peer dependency） | | |
| permission | 权限 | | | |
| persistence | 持久化 | | | |
| persona | 人格设定 | | | |
| pipeline | 流水线 | | | |
| plugin | 插件 | | | |
| policy | 策略 | | | |
| port | 端口 | | | 依赖反转边界端口（如 `TransportAdapter`、`ModelAdapter`、`Clock`、`Rng`、`IdSource`） |
| prompt | 提示词 | | | |
| provider | 提供方 | | | |
| quality gate | 质量门禁 | | | |
| quiescence | 完全停稳 | | 静默、静止状态 | 生命周期与清理全部结算后的状态 |
| quota | 配额 | | | |
| reconciliation | 对账 | | 协调 | 对超期或 `in-doubt` 指令通过状态查询确认最终结果 |
| registry | 注册表 | | | |
| replay | 回放 | | | |
| resolver | 解析器 | | | |
| rollout | 灰度发布 | | | 支持 `pinned` 与按哈希百分比 `staged` 的行为树模板发布策略 |
| round | 轮次 / Round | | | 会话中的策略外层周期；具体按上下文与既有约定使用 |
| runtime | 运行时 | | | |
| sandbox | 沙箱 | | | |
| schedule | 定时调度 / 时段窗口 | | | `schedule` 行为树节点指「活动时段窗口」；`@game-agent/schedule` 指「定时调度」 |
| service | 服务 | | | |
| session | 会话 | | | |
| settlement | 结算 | | | 指令从已受理状态进入终态（`succeeded` / `failed`）的过程 |
| sidecar record | 伴随记录 | | 旁挂记录 | 同目录下的 `*.i18n.yaml` 一致性记录文件 |
| simulated game | 模拟游戏 | | | `@game-agent/transport-simulated` 提供的内置确定性游戏环境 |
| smoke test | 冒烟测试 | | | |
| snapshot | 快照 | | | |
| source of truth | 真源 | | 事实来源、唯一来源 | |
| step | 步骤 | | | |
| store | 存储 | | | |
| stream | 流 | | | |
| structural signature | 结构签名 | | | 门禁提取的标题、列表、表格、代码块与链接结构序列 |
| system prompt | 系统提示词 | | | |
| takeover lease | 接管租约 | | | 人工运维临时接管特定 agent 控制权的租约机制 |
| token usage | token 用量 | | | |
| tool | 工具 | | | |
| transport adapter | 传输适配器 | | | 实现 `TransportAdapter` 端口的游戏连接适配器 |
| turn | 轮次 | | | |
| untrusted text | 非可信文本 | | | 经 `UntrustedText` 标记的玩家发言或外部游戏文本 |
| visibility cropping | 可见性裁剪 | | | 白名单过滤 → 数值粗化 → 体积预算的三段式顺序裁剪 |
| whitelist | 白名单 | | | |
| workflow | 工作流 | | | |
| workspace | 工作区 | | | |
