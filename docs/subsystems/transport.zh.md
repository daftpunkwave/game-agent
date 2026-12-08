# 传输适配子系统

[English](transport.md) | 中文

[`packages/transport/`](../../packages/transport/README.zh.md) 将具体游戏通信协议完全隔离在 [`TransportAdapter`](../../packages/protocol/contracts/README.zh.md) 端口之后。传输层只负责翻译指令、快照与事件，对行为树、LLM（大语言模型）适配器与可见性裁剪规则保持无知。

## 内置适配器

| 包名 | 协议 | 能力声明 | 适用场景 |
|---|---|---|---|
| [`@game-agent/transport-mcp`](../../packages/transport/transport-mcp/README.zh.md) | Streamable-HTTP MCP（`McpTransportAdapter`） | `honorsIdempotencyKey` 可配（默认 false）、`deliversEvents: boolean`、`canPauseGameTime` 可配 | 暴露 MCP 工具的本地游戏模组与游戏服务桥接器 |
| [`@game-agent/transport-simulated`](../../packages/transport/transport-simulated/README.zh.md) | 内存农场模拟（`SimulatedGameTransport`） | `honorsIdempotencyKey: true`、`deliversEvents: true`、`canPauseGameTime: false` | 确定性加速模拟运行与网关/行为树集成测试 |

## `McpTransportAdapter` 约定

- **动作映射**：`listTools` 返回的 MCP 工具除保留的 `snapshotTool`、`eventsTool` 与 `statusTool` 外，全部投影为 `ActionSpec`；列在 `resourceConsumingTools` 中的工具会标记 `consumesResources: true`。若游戏未公开配置的工具，启动会失败。
- **结构化回执**：发送动作后会检查 `{ receipt: 'accepted' | 'rejected' | 'completed', correlationId?, expectedSettleAt?, reason?, outcome? }` 结构化载荷；未返回该字段的成功响应按纯文本 `completed` 处理。MCP `_meta` 中会发送意图幂等键。
- **拉取式事件**：配置 `eventsTool` 后，`poll()` 最多按 `maxPagesPerPoll`（默认 `10`）页数读取 `hasMore`，映射有效的 `playerText` 并更新游标。若达到上限后仍有后续页，runtime 会再次执行。

## `SimulatedGameTransport` 约定

- **手动加速时钟**：严格读取注入 `Clock`（在 CLI 模拟中为 `ManualClock`）；调用方推进时钟后调用 `advance()` 以释放到期的 `farm.upgraded` 结算事件。
- **隐藏视野裁剪验证**：快照除 `city` 外故意附带未列白名单的 `intel` 视角，用于验证 `VisibilityPolicy` 会在进入认知层前彻底剔除不可见数据。

## 通过 MCP 提供游戏

- **服务端绑定**：[`@game-agent/mcp-game-server`](../../packages/transport/mcp-game-server/README.zh.md) 以上述保留工具与回执结构提供任意 `GameService`（动作、可带幂等键的指令、快照、游标之后的事件、指令状态），每个请求服务一个已认证账号。
- **模拟游戏服务端**：[`@game-agent/simulated-game-server`](../../packages/transport/simulated-game-server/README.zh.md)（`game-agent sim-server`）在回环端口上提供多账号的 [`@game-agent/simulated-game`](../../packages/transport/simulated-game/README.zh.md)；协议时间使用共享时钟，游戏时间可以更快。

编写新的传输适配器请参考[新增游戏传输适配器](../cookbook/adding-a-game-adapter.zh.md)。
