# game-agent

[English](README.md) | 中文

**game-agent 是一个没有屏幕的游戏客户端。**

game-agent 是一个面向语言模型 agent（智能体）的开源运行时，让 agent 通过游戏自身的接口参与真实游戏：遵循相同的指令、相同的规则，并获取与真人玩家完全一致的信息。只要接入游戏对应的适配器——无论是本地模组（mod）暴露的 MCP 服务器，还是在线游戏服务器的客户端协议——运行时就能驱动 agent 连入、观察、决策并像玩家一样行动，而无需渲染任何画面。

它的设计初衷，是让游戏 AI（人工智能）不再只是写死的脚本 NPC，而成为真正的参与者：持有独立账号、遵守承诺、记住谁曾提供过帮助、在夜间休眠，并在凌晨三点主城遇袭时及时做出反应。

> **当前状态：早期开发中。** 运行时核心、行为树（behavior tree）引擎、网关、模拟游戏（simulated game）、MCP 传输层、集群（fleet）模型、kernel（插件内核）、能力插件栈、CLI（命令行界面）、终端接入客户端与 Web 界面均已实现并具备测试覆盖。集群实时监控 TUI（终端用户界面）与桌面端应用仍在路线图上。接口后续可能发生变更。

## 为什么需要新的运行时

让模型直接调用游戏 API 并不难，但让模型成为可信的真实玩家完全是另一回事，因为真实游戏会在三个方面击穿朴素智能体。

1. **最关键的信息是服务端推送，而非主动请求。** 遭到侦察、攻击或收到求援都会以服务端事件的形式推送，不附带任何请求上下文。每个 game-agent 实例都拥有由传输层喂入、基于单调游标寻址的事件收件箱（`EventInbox`）。MCP 这类请求–响应通道负责发送动作，而不承担事件流投递职责。
2. **指令回执不等于最终结算结果。** 返回 `accepted`（已受理）只表示已入队，战斗可能四十分钟后才结算。每条指令都会写入意图账本（`IntentLedger`），仅当游戏上报带有服务端关联 id 的结果事件时才完成结算（settlement）。超期（overdue）指令通过查询接口对账（reconciliation），绝不盲目重发；发送过程中抛错的指令会标记为 *in-doubt*（状态存疑），而不会当作失败。
3. **模型不能坐在热路径上。** 本地模组可以在模型思考时暂停游戏时间，而在线游戏服务器不会暂停。game-agent 在 agent 侧运行可编辑的行为树：日常常规事务以零 token 成本由规则执行，仅在显式的决策节点（`decision`）上唤醒模型一次，且仅提供收窄后的工具子集。

上述所有机制遵循同一条铁律：**agent 只能看到玩家能看到的信息。** 每一份状态快照与事件在进入行为树或模型前，都必须依次通过三段式可见性裁剪（字段白名单、数值粗化、体积预算，顺序固定）。其他玩家编写的文本会作为带标记的非可信数据进入，绝不能变成系统指令。

## 架构概览

```text
Game (local mod | online game server)
  ⇅  Transport adapter   MCP · simulated game · per-game WebSocket/HTTP adapters
  ⇅  Gateway             ingress: settle intents → crop to player-visible → tag player text → inbox
                         egress:  validate → quota → record in ledger → jitter → send
  ⇅  Agent runtime       behavior tree ticks on events and timers; AI nodes run bounded model decisions
  ⇄  Control plane       CLI, terminal attach, web UI today · desktop next
```

- **MCP 只是一种接入方式，而非整体架构。** 它适合本地模组以及对外暴露工具的游戏服桥接器。拥有私有客户端协议的在线游戏则通过直连传输适配器对接。二者共同隐藏在统一的 `TransportAdapter` 端口之后。
- **行为树驻留在 agent 侧且以数据形式存在。** 行为树采用带版本号的 JSON，支持精确到节点路径的校验错误定位、不可变的路径寻址编辑操作，并支持向运行中的 agent 热替换。
- **一切皆插件。** 仓库内的 kernel 将各项能力组装为具备作用域生命周期与可逆副作用（effect）的插件，使同一组包既能运行在单机进程中，也能部署到服务器分片。

## 两种运行方式

| | 本地单机 | 集群托管 |
|---|---|---|
| 适用对象 | 单台机器上的单个玩家 | 在服务器上托管大量 agent 的运维人员（operator） |
| 启动入口 | `game-agent run` 或 `game-agent --profile` | 无头模式的 `game-agent` CLI；无图形界面 |
| 游戏连接 | 通常是游戏本地启动的 MCP 服务器 | 面向具体游戏的传输适配器 |
| NPC 决策 | 行为树中的 AI 节点通过 `AgentLoop` 发起有界轮次 | 采用相同的行为树机制，每个 NPC 拥有独立的 `Agent` 和 `Session` |
| 运维能力 | 校验与查看行为树结构，或执行一次性任务 | 集群文档：档案管理、批量创建与释放、接管租约（takeover lease）、消费限额、灰度发布、审计日志 |

每个受托管的 agent 都拥有独立的单飞调度器（single-flight scheduler）：收到新事件、到达行为树下一次定时器或心跳周期时触发步进；单个 agent 出错会触发指数退避，而不会阻塞同进程中的其他 agent。

## 快速开始

需要 Node.js 24.22.3 及以上 24.x 版本（或 26.13.1 及以上）与 pnpm；`pnpm install` 会拒绝其他 Node.js 版本。

```sh
pnpm install
pnpm build

# Check and inspect a behavior tree
pnpm game-agent tree validate examples/simulated-farm/tree.json
pnpm game-agent tree outline examples/simulated-farm/tree.json

# Run eight in-game hours against the built-in simulated game on an accelerated clock
pnpm game-agent simulate --tree examples/simulated-farm/tree.json --hours 8 --step-minutes 5 --category decision,settlement

# Manage a fleet
pnpm game-agent fleet publish --file .game-agent/fleet.json --tree examples/simulated-farm/tree.json
pnpm game-agent fleet create --file .game-agent/fleet.json --template simulated-farm@1 --count 3 \
  --region qa --server s1 --account pool-a --risk conservative --active 08:00-12:00,19:00-23:00
pnpm game-agent fleet list --file .game-agent/fleet.json

# Play a local game that exposes MCP (edit the example first)
MODEL_API_KEY=... pnpm game-agent run --config examples/local-mcp-game/agent.json
```

在给定行为树、随机种子与持续时长的前提下，模拟运行完全具有确定性。其中的 AI 决策节点默认使用脚本化占位模型，用于验证规则层与网关链路，而非评估模型判断能力。

## 行为树即数据

```json
{
  "format": "game-agent.tree/v1",
  "id": "simulated-farm",
  "version": 1,
  "root": {
    "type": "selector",
    "children": [
      { "type": "sequence", "name": "upgrade when affordable", "children": [
        { "type": "condition", "check": "blackboard.atLeastKey", "args": { "key": "city.wood", "minKey": "city.upgradeCost" } },
        { "type": "action", "action": "upgrade_farm", "args": {} }
      ] },
      { "type": "cooldown", "ms": 3600000, "child":
        { "type": "decision", "purpose": "Decide whether anything is worth doing.", "tools": ["gather", "say"], "maxProposals": 1, "timeoutMs": 30000 } }
    ]
  }
}
```

| 节点家族 | 节点类型 |
|---|---|
| 组合节点 | `sequence`、`selector`、`parallel` |
| 装饰节点 | `inverter`、`cooldown`、`schedule`（每日活动时段窗口） |
| 叶子节点 | `condition`、`action`（等待结算而非回执）、`decision`（AI 节点）、`wait-event`、`set` |

可见游戏状态经过裁剪后，会按 `<view>.<field>` 形式镜像写入 blackboard（黑板），确保规则节点与模型读取同一份玩家可见世界视图。

## 仓库导览

| 区域 | 路径 | 职责 |
|---|---|---|
| 文档中心 | [docs/README.zh.md](docs/README.zh.md) | 架构设计、开发配置、测试策略、子系统参考、实操手册（cookbook）、用户指南与双语规范 |
| 工作区包 | [packages/README.zh.md](packages/README.zh.md) | 分层运行时包与 kernel 能力包分组索引（`@game-agent/*`） |
| 应用程序 | [apps/README.zh.md](apps/README.zh.md) | 面向用户的可执行程序与前端入口（[apps/cli](apps/cli/README.zh.md)、[apps/web](apps/web/README.zh.md)） |
| 运行示例 | [examples/README.zh.md](examples/README.zh.md) | 可直接运行的行为树、可见性策略与 MCP 配置示例 |
| 仓库脚本 | [scripts/README.zh.md](scripts/README.zh.md) | 构建、边界、文件头、许可声明、冒烟、提交规范与文档质量门禁 |
| GitHub 自动化 | [.github/WORKFLOWS.zh.md](.github/WORKFLOWS.zh.md) | CI 工作流、PR／Issue 模板与依赖许可检查配置 |
| 智能体工程规范 | [.agents/README.zh.md](.agents/README.zh.md) | 工程宪章规范目录与可复用文档技能 |

层间约定详见 [docs/architecture.zh.md](docs/architecture.zh.md)，全部 50 个分组、270 个工作区包索引详见 [packages/README.zh.md](packages/README.zh.md)。

## 路线图

- 用于实时监控集群的 TUI 与桌面端应用。
- 支持进程重启恢复的持久化收件箱与意图账本存储。
- 面向在线游戏的 WebSocket/HTTP 传输适配器模板。
- 用于离线评估 AI 决策节点的已录制决策回放能力。
- 人格设定（persona）采样与拟人化参数（响应延迟、注意力窗口与适度非完美操作）。

## 负责任使用

仅在由你拥有、运营或明确获准自动化的游戏中使用 game-agent。当 agent 与真实玩家交互时，请遵守面向玩家及所在司法管辖区的 AI 身份披露规定。

## 参与贡献

请先阅读 [AGENTS.md](AGENTS.md)、[.agents/rules/](.agents/rules/README.md) 与 [CONTRIBUTING.zh.md](CONTRIBUTING.zh.md)。安全漏洞请按 [SECURITY.zh.md](SECURITY.zh.md) 说明私密上报。社区行为准则见 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。

## 许可证

[MIT](LICENSE)。第三方依赖许可声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
