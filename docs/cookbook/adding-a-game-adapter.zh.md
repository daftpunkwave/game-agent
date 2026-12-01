# 新增游戏传输适配器

[English](adding-a-game-adapter.md) | 中文

游戏通过实现 [`TransportAdapter`](../../packages/protocol/contracts/README.zh.md) 接口接入 **game-agent**，适配器（adapter）源码放置在 `packages/transport/` 下。运行时统一经由 `EgressGateway` 发送指令、经由 `IngressGateway` 接收快照与事件，使适配器只负责底层协议转换。

## 1. 实现 `TransportAdapter` 端口

按约定实现接口方法，并如实声明 `TransportCapabilities`：

| 成员 | 约定 |
|---|---|
| `capabilities` | 如实声明 `{ honorsIdempotencyKey, deliversEvents, canPauseGameTime }`；`EgressGateway` 与恢复策略会据此自动调整 |
| `connect(signal?)` / `close()` | 建立并安全释放传输会话，同时响应 `AbortSignal` 取消信号 |
| `listActions(signal?)` | 返回 `ActionSpec[]`（含 `name`、`description`、`parameters`、`consumesResources` 与可选 `tags`） |
| `send(intent, signal?)` | 将单条 `GameIntent`（`agentId`、`action`、`args`、`idempotencyKey`）发往服务端并返回 `completed`、`accepted`（含 `correlationId`）或 `rejected` |
| `snapshot(agentId, signal?)` | 返回按游戏视角划分的 `RawSnapshot`（`{ agentId, takenAt, views }`） |
| `subscribe(listener)` | 注册 `RawGameEvent` 监听回调，并返回对应的退订函数 |
| `poll?(signal?)` | 可选轮询钩子；当传输层无服务端推送时由运行时在每步调用（如 [`McpTransportAdapter`](../../packages/transport/transport-mcp/README.zh.md)） |
| `queryCommand?(correlationId, signal?)` | 可选对账接口，按 `correlationId` 返回 `pending`、`succeeded`、`failed` 或 `unknown` |

对于 `consumesResources: true` 的动作，除非服务端保证 `honorsIdempotencyKey: true`，否则切勿在捕获发送错误后静默重发指令。

## 2. 安全传递玩家文本

只要聊天、邮件或公告板等包含其他玩家编写的自由文本，就应当放入 `RawGameEvent.playerText`（`{ speaker, channel, text }`）。`IngressGateway` 在写入 `EventInbox` 前会统一通过 `tagUntrustedText` 为其打上非可信文本（untrusted text）标记，防止提示词注入冒充系统指令。

## 3. 编写三段式 `VisibilityPolicy`

在示例或集成配置中为你的游戏编写 [`VisibilityPolicy`](../../packages/protocol/gateway/README.zh.md)。网关按不可变的三段顺序执行可见性裁剪（visibility cropping）：

1. 字段白名单（`views` 与 `events` 中的 `FieldRule[]`，未列入者默认丢弃）。
2. 数值粗化（`bucket`、`bands` 或 `significant` 精度降级）。
3. 体积预算（`maxStringLength`、`maxArrayItems`、`maxFieldsPerView`）。

```json
{
  "views": {
    "city": {
      "fields": [
        { "path": "food" },
        { "path": "wood" },
        { "path": "farmLevel" }
      ]
    }
  },
  "events": {
    "farm.upgraded": {
      "fields": [{ "path": "farmLevel" }],
      "tags": ["spending"]
    }
  },
  "budget": {
    "maxStringLength": 200,
    "maxArrayItems": 20,
    "maxFieldsPerView": 20
  }
}
```

## 4. 遵守分层边界并完成验证

将传输包放入 `packages/transport/<name>`（参见[新增工作区包](adding-a-package.zh.md)）：仅依赖协议包、基础工具包与对应传输协议 SDK，禁止导入认知包（`agent-runtime`、`decision`、`behavior-tree`）或 kernel 包，并通过契约测试与 `pnpm check` 验证。
