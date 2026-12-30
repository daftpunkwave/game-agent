---
description: "与协议无关的多账号模拟游戏：资源、需要结算时间的升级与训练、护盾、聊天、来袭、加速游戏时钟、按游标读取的事件，以及账号数据存储。"
kind: "package-library"
---

# @game-agent/simulated-game

[English](README.md) | 中文

## 概述

`@game-agent/simulated-game` 是一个服务多个账号、不含协议代码的小型通用游戏。`GameWorld` 执行指令、结算需要时间的工作、触发来袭与 NPC 发言，并为每个账号按游标记录事件。`GameClock` 让游戏时间相对注入的时钟加速、减速或暂停，账号数据存储为每个账号保存带修订号的条目。需要针对账号、延迟结算与加速时间测试 agent 时选用本库；`@game-agent/simulated-game-server` 通过 MCP 提供它。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

在一个 `Clock` 上创建 `GameClock`，再用规则、账号与 `Rng` 创建 `GameWorld`；按账号调用 `execute`、`snapshot`、`readEvents` 与 `commandStatus`。

### 何时选用

测试或服务端需要一个多账号游戏——指令延后结算、事件可按游标重读、时间可加速——时选用本库。若只需要单个进程内 `TransportAdapter`、不涉及账号与服务端，请改用 `@game-agent/transport-simulated`。`DEFAULT_GAME_RULES` 与 `DEFAULT_ACCOUNTS` 是普通数据，可以整体替换。

### 调用入口

回执遵循传输约定；被拒绝的指令不改变任何状态，并说明缺什么。账号不存在时抛出错误码为 `'SIM_UNKNOWN_ACCOUNT'` 的 `GameAgentError`。

```ts
import { DEFAULT_ACCOUNTS, DEFAULT_GAME_RULES, GameClock, GameWorld } from '@game-agent/simulated-game'
import { ManualClock, SeededRng } from '@game-agent/ports'

const base = new ManualClock(0)
const world = new GameWorld({ clock: new GameClock(base, { rate: 60 }), rng: new SeededRng(1), rules: DEFAULT_GAME_RULES, accounts: DEFAULT_ACCOUNTS })
world.actions().find(action => action.name === 'upgrade')?.semantics
// { completion: 'deferred', completionEvents: ['building.upgraded'] }
world.execute('account-1', 'upgrade', { building: 'farm' }) // { receipt: 'accepted', correlationId, expectedSettleAt }
base.advance(10_000)
world.readEvents('account-1', null, 100).events // [building.upgraded with the same correlationId]
```

[`src/rules.ts`](src/rules.ts) 中的动作目录描述预期行为。对于 `upgrade`，事件名告诉 agent 应关注哪种事件，匹配的 `correlationId` 则指出具体结算了哪条指令。游戏还为 `train` 声明了互斥组 `training`，并根据 `rules.shieldCost` 中的非零项计算即时动作 `raise_shield` 的资源消耗。

游戏世界与账号数据契约见 [`src/world.ts`](src/world.ts) 和 [`src/account-data.ts`](src/account-data.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

世界为每个账号维护一份可变状态，另有一个按游戏时间排序的最小堆，存放将来要处理的事项（结算、来袭、NPC 发言）。

### 设计要点

- **被动与主动驱动结果一致**：每次读取与指令都会先处理到期事项；`nextDueAt()` 让服务端只为下一个事项排一个定时器，两种方式演化完全相同。
- **两条时间轴**：规则使用游戏时间；`expectedSettleAt` 与 `occurredAt` 换算到 agent 共享的基准时钟，游戏时间放在 `gameTime` 字段。
- **可见性**：快照只含玩家看得到的内容（`clock`、`city`、`costs`、`army`、`alliance`、`threats`）；来袭强度只以 `small`、`medium`、`large` 呈现。`snapshot(id, true)` 额外提供含确切数值的 `intel` 视图，用于测试可选裁剪。
- **不可信文本**：账号之间与 NPC 的发言只出现在 `playerText` 中，绝不复制进事件字段。
- **公开聊天身份**。内置账号各有独立的 `AccountProfile.speakerRef`。以 `player:` 开头，后接 1 至 64 个小写英文字母、数字、下划线或连字符。请分配与私有账号 ID 和凭据无关的唯一公开标识，改名或重新加载目录时保持不变。未配置此字段的账号与脚本发言均省略该标识。系统不会从显示名或消息内容推断身份。
- **可复现**：随机性只来自注入的 `Rng`，名称排序使用 `compareCodeUnits`，因此相同种子与指令序列演化相同。
- **账号数据**：`MemoryAccountDataStore` 与 `FileAccountDataStore` 遵循同一契约：名称限 `[a-z0-9_.-]`，值是有大小上限的 JSON，每次写入修订号加一，`expectedRevision` 使写入成为比较并设置（0 表示“必须不存在”）。

### 源码导航

| 文件 | 职责 |
|---|---|
| [`src/world.ts`](src/world.ts) | `GameWorld`：指令、幂等回执、事件、状态 |
| [`src/commands.ts`](src/commands.ts) | 采集、升级、训练、护盾与聊天指令 |
| [`src/happenings.ts`](src/happenings.ts) | 结算、来袭与 NPC 发言 |
| [`src/state.ts`](src/state.ts) | 账号状态与玩家可见视图 |
| [`src/rules.ts`](src/rules.ts) | `GameRules`、默认值与动作目录 |
| [`src/accounts.ts`](src/accounts.ts) | 账号目录及其校验 |
| [`src/clock.ts`](src/clock.ts) | `GameClock` |
| [`src/event-log.ts`](src/event-log.ts) | 带保留上限、按游标读取的事件日志 |
| [`src/scheduled.ts`](src/scheduled.ts) | 待处理事项的最小堆 |
| [`src/account-data.ts`](src/account-data.ts) | `AccountDataStore` 端口与内存实现 |
| [`src/account-data-file.ts`](src/account-data-file.ts) | 文件实现，每个账号一个原子替换的文档 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/simulated-game-server`](../simulated-game-server/README.zh.md) — 通过 MCP 把本游戏提供给 agent。
- [`@game-agent/mcp-game-server`](../mcp-game-server/README.zh.md) — 服务端把本游戏适配到的 `GameService` 端口。
- [`@game-agent/ports`](../../util/ports/README.zh.md) — `Clock`、`ManualClock` 与 `SeededRng`。
- [`@game-agent/transport-simulated`](../transport-simulated/README.zh.md) — 单 agent 的进程内测试替身。

-----

<a id="model-experience"></a>
## 模型体验

间接影响，通过 `@game-agent/transport-mcp`、`@game-agent/gateway` 与 `@game-agent/decision` 作用：动作目录与快照视图会成为 `ActionSpec` 与观测，经可见性策略裁剪后才进入决策节点。

#### KV Cache 影响

无直接影响；给定 `GameRules` 时动作目录固定，提供这些动作的决策提示词工具部分保持稳定。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

- 世界状态只在内存中，进程重启即重置；只有账号数据可以保存到文件。
- 内容刻意保持通用（三种资源、五种建筑、一种部队、来袭、聊天），不模拟任何真实游戏。
- `FileAccountDataStore` 在单个进程内串行写入；多个进程共用一个目录时没有协调。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
