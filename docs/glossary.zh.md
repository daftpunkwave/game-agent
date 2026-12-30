# 术语词汇表

[English](glossary.md) | 中文

本词汇表定义 **game-agent** 全仓库文档使用的标准领域与运行时术语。引用词条请使用标准标题或 `<a id>` 锚点；实现细节位于各包 README 与子系统参考页中。

## 游戏客户端与协议

- **无头游戏客户端（headless game client）** — 直接连接到游戏指令与事件接口的 agent（智能体）运行时，不渲染画面也不模拟图形界面操作。 <a id="headless-game-client"></a>
- **`TransportAdapter`** — 位于 `@game-agent/contracts` 中的唯一游戏连接端口；显式声明能力标志（`honorsIdempotencyKey`、`deliversEvents`、`canPauseGameTime`），并将 MCP 或模拟游戏等具体协议转换为标准回执、快照与事件。 <a id="transport-adapter"></a>
- **`IngressGateway`** — 位于 `@game-agent/gateway` 的单一入站边界，按固定顺序处理每一条原始事件与状态快照：结算意图、裁剪可见性、标记玩家文本并写入 `EventInbox`。 <a id="ingress-gateway"></a>
- **`EgressGateway`** — 位于 `@game-agent/gateway` 的单一出站边界，在动作抵达 `TransportAdapter` 前依次执行 schema 校验、每日配额检查、意图账本（`IntentLedger`）记录、注入抖动（jitter）延迟与发送。 <a id="egress-gateway"></a>
- **`IntentLedger`** — 位于 `@game-agent/intent-ledger` 的指令生命周期追踪账本，维护意图在 `recorded`、`sent`、`accepted`、`overdue`、`in-doubt`、`rejected`、`succeeded`、`failed` 与 `unknown` 之间的状态迁移。 <a id="intent-ledger"></a>
- **`in-doubt`（状态存疑）** — 当 `TransportAdapter.sendCommand` 在发送过程中抛出异常时记录的意图状态；由于游戏服务端可能已经执行该指令，运行时绝不将其标为失败，也绝不自动重试。 <a id="in-doubt"></a>
- **`EventInbox`** — 位于 `@game-agent/inbox` 的单调游标有界事件队列，按事件 id 执行去重并统计溢出条数。 <a id="event-inbox"></a>
- **可见性裁剪（visibility cropping）** — 位于 `@game-agent/gateway` 的不可变三段式过滤器（`cropFields`），严格按「字段白名单 → 数值粗化（`bucket`、`bands`、`significant`）→ 体积预算」顺序执行，确保 agent 仅可见真人玩家可见的数据。 <a id="visibility-cropping"></a>
- **`UntrustedText`** — 为玩家撰写的游戏文本加注的包装结构，携带启发式标记（`claims-authority`、`requests-assets`）供规则节点门控使用，绝不作为可信系统指令处理。 <a id="untrusted-text"></a>

## 认知层与集群管理

- **行为树（behavior tree）** — 采用 `game-agent.tree/v1` JSON（`@game-agent/behavior-tree`）表示的 agent 侧规则树。每个 tick 同步执行组合节点（`sequence`、`selector`、`parallel`）、任务调度节点（`priority`、`task`）、装饰器（`inverter`、`cooldown`、`schedule`）与叶子节点（`condition`、`action`、`decision`、`wait-event`、`set`），并通过句柄轮询异步工作。 <a id="behavior-tree"></a>
- **blackboard（黑板）** — 以 `<view>.<field>` 键保存的裁剪后可见状态视图，由行为树规则与有界 AI `decision` 节点共同读取。 <a id="blackboard"></a>
- **`DecisionEngine`** — 位于 `@game-agent/decision` 的有界 AI 决策协调器，每次 `decision` 节点唤醒时仅调用一次模型，提供前缀稳定的系统提示词、按名称排序的受限工具集、裁剪后的观测快照、近期收件箱事件以及隔离标记的非可信玩家文本。 <a id="decision-engine"></a>
- **集群（fleet）** — 由 `@game-agent/fleet` 管理的 JSON 文档集合，涵盖 agent 档案、不可变行为树模板、固定版本（`pinned`）或按哈希比例（`staged`）的灰度发布策略、接管租约、消费上限与仅追加审计日志。 <a id="fleet"></a>
- **接管租约（takeover lease）** — 当人类运维人员（operator）直接人工操作某账号时，在集群档案中记录的自动控制权暂停租约。 <a id="takeover-lease"></a>

## 插件内核与能力 seam

- **kernel（插件内核）** — 仓库内置的插件微内核（`@game-agent/kernel` 分组），提供 `Context`、`Service`、作用域 `Fiber` 生命周期、类型化 `Events`、`effect()` 资源回收以及配置加载栈（`kernel-loader`、`kernel-include`、`kernel-group`、`hmr`）。 <a id="kernel"></a>
- **能力 seam（capability seam）** — 可替换能力的完整三角色模型：一个 **Service Definition**（注册 `ctx.<key>` 与类型词汇的 kernel `Service` 类）、一个或多个 **Service Provider**，以及注入该服务的 **Consumer**（消费方）。 <a id="capability-seam"></a>
- **Typert** — 在 `pnpm generate:typert` 阶段编译的仓库内置类型反射、schema 注册表与 `@Remote` RPC 绑定生成系统（`@game-agent/typert-*`）。 <a id="typert"></a>
- **profile** — `$GAME_AGENT_HOME/profiles/<name>` 下的命名启动目录，将有序 `bundle` 补丁层（`gameAgent.profile.bundles`）与用户 `game-agent.patch.yml` 覆盖配置叠加组合。 <a id="profile"></a>
- **bundle** — 在 `package.json` 中声明 `gameAgent.bundle.patch` 的配置包（如 `@game-agent/base`、`@game-agent/headless`），用于在 profile 组合中插入或覆盖插件条目。 <a id="bundle"></a>
