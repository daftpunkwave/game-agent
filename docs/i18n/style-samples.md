# 翻译语体样例（style samples）

本文件是 **game-agent** 双语文档的语体校准锚点：每组样例包含一段英文原文与一段人工定稿的中文译文，覆盖本仓库文档的主要文体。翻译或评审时对照最接近的样例，同时严格遵循 [terminology.md](terminology.md) 与 [translation-rules.md](translation-rules.md)。本文件中英对照、自成双语，不参与双语配对门禁检查（见 [README.md](README.md) 排除清单）。

## ① 架构叙述

> game-agent is an open runtime for language-model agents that play real games through the game's own interface: the same commands, the same rules, and the same information a human player has. Give it an adapter for a game, whether an MCP server exposed by a local mod or the client protocol of an online game server, and it runs an agent that connects, watches, decides, and acts like a player without rendering a single frame.

game-agent 是一个开源运行时，让大语言模型（LLM）agent（智能体）通过游戏自身接口参与真实游戏：使用与真人玩家相同的指令、规则与可见信息。只要为游戏接入一个适配器（adapter）——无论是本地模组暴露的 MCP 服务，还是在线游戏服务器的客户端协议——运行时就能驱动 agent 连入、观察、决策并像真实玩家一样行动，而无需渲染任何一帧画面。

## ② 网关与安全边界规则

> One rule governs all of it: **an agent sees only what a player sees.** Every snapshot and event passes a three-stage crop (field whitelist, then value coarsening, then size budget, in that order) before it reaches either the tree or the model. Text written by other players enters as tagged, untrusted data and can never become an instruction.

所有设计遵循同一条铁律：**agent 只能看到真人玩家能看到的信息。** 每一份状态快照与服务端事件在进入行为树（behavior tree）或模型之前，都必须依次经过三段式可见性裁剪（字段白名单、数值粗化、体积预算，顺序不可颠倒）。其他玩家输入的文本会作为带标记的非可信数据进入，绝不能成为系统指令。

## ③ 测试与门禁说明

> Every gateway stage, node outcome, decision, reconciliation, and fault produces a `TraceRecord` with an agent id, a category, game-defined tags, and structured details. Simulation is deterministic for a given tree, seed, and duration because time, randomness, and identifier generation are injected through explicit ports (`Clock`, `Rng`, `IdSource`).

每个网关阶段、行为树节点结果、决策、对账与故障都会生成一条 `TraceRecord`，携带 agent 标识、类别、游戏自定义标签与结构化详情。由于时间、随机数与标识生成全部通过显式端口（`Clock`、`Rng`、`IdSource`）注入，在给定行为树、随机种子与持续时长下，模拟运行完全具有确定性。

## ④ 包参考文档风格

> `IngressGateway.accept` settles pending intents by server-issued correlation id, crops raw payloads against the visibility policy, tags player-authored text as untrusted data, and appends deduplicated events into `EventInbox`. Choose this package at the single boundary where raw transport events enter an agent runtime.

`IngressGateway.accept` 按服务端颁发的关联 id 结算待处理意图，依据可见性策略裁剪原始负载，将玩家文本标记为非可信数据，并把去重后的事件写入 `EventInbox`。在原始传输事件进入 agent 运行时的唯一边界处，应选用本包。

## 从样例提炼的要点

- 使用规范工程中文，主谓完整、语态明确；英文中的抽象主语或被动语态，在中文中补全为具体组件或门禁主体。
- 所有代码标识符、类名、方法名、事件名、路径与命令行参数保持 code span 原文，并在中英文字符与数字之间留一个半角空格。
- 严格遵守 [terminology.md](terminology.md) 中规定的首次出现括注及禁用译法。
