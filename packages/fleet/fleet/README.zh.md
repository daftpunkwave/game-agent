---
description: "多 agent 集群档案、不可变行为树模板、FNV-1a 灰度发布、运维人员接管租约、审计日志与原子 JSON 存储。"
kind: "package-library"
---

# @game-agent/fleet

[English](README.md) | 中文

## 概述

`@game-agent/fleet` 用于在 `game-agent.fleet/v1` JSON 文件中管理批量 agent（智能体）档案、不可变行为树（behavior tree）模板版本、灰度发布、接管租约（takeover lease）与消费上限。`apps/cli`（`game-agent fleet`）和集群（fleet）编排脚本通过注入 `Clock` 与 `IdSource` 端口构建 `Fleet`，并用 `loadFleetDocument` 和 `saveFleetDocument` 持久化变更。每次变更命令都会先追加带运维人员署名的审计记录，再原子落盘。由于不提供跨进程锁或游戏专有指令，同一时刻只能由一个运维进程持有单个集群文件。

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

### 何时选用

当需要在 kernel（插件内核）插件运行时之外批量管理 agent 群体、发布经过校验的行为树版本、计算灰度发布目标版本（`effectiveTreeVersion`），或协调人工运维接管时，应选用 `@game-agent/fleet`。本包是纯 TypeScript 库，不暴露 kernel 服务入口；单个 agent 的执行循环由 `@game-agent/agent-runtime` 与 `@game-agent/behavior-tree` 承担。

### 入口用法

通过 `loadFleetDocument` 读取 `FleetDocument`，创建 `Fleet(document, clock, ids)` 实例执行运维命令，再用 `saveFleetDocument` 写回文件。完整导出类型与命令方法见 [`src/index.ts`](src/index.ts)。

```ts
import { Fleet, loadFleetDocument, saveFleetDocument } from '@game-agent/fleet'
import { SystemClock, SequentialIds } from '@game-agent/ports'

const document = await loadFleetDocument('fleet.json')
const fleet = new Fleet(document, new SystemClock(), new SequentialIds())
fleet.publishTemplate(treeDefinition, 'ops-alice')
fleet.setRollout('simulated-farm', { kind: 'staged', targetVersion: 2, percent: 25 }, 'ops-alice')
await saveFleetDocument('fleet.json', fleet.document)
```

若传入 `loadFleetDocument` 的文件不存在，会返回 `emptyFleet()`；若文件存在但 `format` 字段不是 `'game-agent.fleet/v1'`，则抛出 `GameAgentError('INVALID_FLEET_FILE')`。所有变更命令都会先校验生命周期流转与模板版本，并在修改状态前抛出 `INVALID_COUNT`、`UNKNOWN_TEMPLATE`、`UNKNOWN_AGENT`、`INVALID_LIFECYCLE`、`INVALID_LIMIT`、`INVALID_TREE`、`VERSION_EXISTS` 或 `INVALID_ROLLOUT`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

`model.ts` 定义了纯 JSON 结构的 `FleetDocument`（`format: 'game-agent.fleet/v1'`），包含 `agents`、`templates`、`rollouts` 与 `audit` 四个字段。`Fleet` 将领域变更与文件 I/O 分离：每个变更命令（`create`、`release`、`setActive`、`beginTakeover`、`endTakeover`、`adjustSpending`、`publishTemplate`、`setRollout`）都通过注入的 `Clock` 生成时间戳、通过 `IdSource` 分配标识，并追加一条 `AuditEntry`。`publishTemplate` 会先调用 `validateTreeDefinition`，再写入不可变的 `TreeTemplateRecord`。`effectiveTreeVersion` 使用 `rolloutBucket(agentId)`（32 位 FNV-1a 哈希取模 `100`），从而在不改写每条档案的前提下跨进程稳定选取灰度百分比内的 agent。`storage.ts` 通过 `writeFileAtomic` 以 `0o600` 文件权限与 `0o700` 目录权限原子覆盖目标文件。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共入口，重导出 `fleet.ts`、`model.ts` 与 `storage.ts` |
| [`src/model.ts`](src/model.ts) | `FLEET_FORMAT`、`AgentProfile`、`TreeTemplateRecord`、`RolloutPolicy`、`AuditEntry`、`FleetDocument` 与 `emptyFleet` |
| [`src/fleet.ts`](src/fleet.ts) | `Fleet` 运维命令类、生命周期守卫、`rolloutBucket` FNV-1a 哈希与审计记录 |
| [`src/storage.ts`](src/storage.ts) | `loadFleetDocument` 格式校验与 `saveFleetDocument` 原子持久化（`0o600`/`0o700`） |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`packages/fleet/`](../README.zh.md) — 分组索引与职责边界。
- [集群子系统](../../../docs/subsystems/fleet.zh.md) — 子系统保障与 CLI 命令映射。
- [`@game-agent/behavior-tree`](../../behavior/behavior-tree/README.zh.md) — 发布到集群中的 `validateTreeDefinition` 与 `game-agent.tree/v1` 模板。
- [`apps/cli`](../../../apps/cli/README.zh.md) — 基于本库构建的 `game-agent fleet` CLI 命令。

-----

<a id="model-experience"></a>
## 模型体验

间接影响：通过 `@game-agent/behavior-tree` 与下游运行时加载 `AgentProfile.tree` 版本及 `Persona` 参数（`risk`、`language`、`messagesPerDay`、`goals`）影响决策，本包自身不直接构造 LLM（大语言模型）提示词或工具定义。

#### KV Cache 影响

本包对 KV Cache 无直接影响；向部分 agent 灰度发布新的 `TreeTemplateRecord` 版本后，仅会改变受影响实例后续执行的 `decision` 节点集合。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制主要集中在并发控制、变更传播边界与凭证隔离方面。

- **无跨进程文件锁**：`storage.ts` 仅保证单次写入的原子性，不提供文件锁；多个运维进程同时写入同一集群文件会导致彼此覆盖。
- **审计数组持续增长**：每次变更都会直接向单个 JSON 文档内的 `FleetDocument.audit` 追加条目，未内置压缩（compaction）、轮转或裁剪机制。
- **不主动通知运行时且不存凭证**：`Fleet` 仅更新档案元数据（`status`、`takeover`、`spending`、`rollouts`）；运行中的 agent 需自行重载文档或由部署控制器通知，且 `AgentProfile.account` 仅保存不透明引用，不存储密钥。
- **灰度发布仅向上兼容版本**：`effectiveTreeVersion` 仅在 `policy.targetVersion > agent.tree.version` 时升级版本；若需回滚，必须更新已固定版本的档案或重新发布更高版本号的模板。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
