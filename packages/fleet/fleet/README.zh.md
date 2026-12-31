---
description: "多 agent 集群档案、不可变行为树模板、FNV-1a 灰度发布、带隔离令牌的接管租约、共享资源协调、审计日志与原子 JSON 存储。"
kind: "package-library"
---

# @game-agent/fleet

[English](README.md) | 中文

## 概述

`@game-agent/fleet` 用于在 `game-agent.fleet/v1` JSON 文件中管理批量 agent（智能体）档案、不可变行为树（behavior tree）模板版本、灰度发布、接管租约（takeover lease）与消费上限。本包还通过本地文件或 HTTP `ResourceCoordinator` 边界提供带 owner 隔离的非透明资源预留。`apps/cli`（`game-agent fleet`）和集群（fleet）编排脚本通过注入 `Clock` 与 `IdSource` 端口构建 `Fleet`，并用 `loadFleetDocument` 和 `saveFleetDocument` 持久化变更。每次变更命令都会先追加带运维人员署名的审计记录，再原子落盘。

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

当需要在 kernel（插件内核）插件运行时之外批量管理 agent 群体、发布经过校验的行为树版本、计算灰度发布目标版本（`effectiveTreeVersion`）、协调人工运维接管，或预留不透明的共享动作资源时，应选用 `@game-agent/fleet`。本包是纯 TypeScript 库，不暴露 kernel 服务入口；单个 agent 的执行循环由 `@game-agent/agent-runtime` 与 `@game-agent/behavior-tree` 承担。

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

调用 `fleet.control(agentId)` 为[应用宿主](../../boot/app/README.zh.md)解析当前授权。选定的行为树在档案规定的活跃时段内运行。档案或灰度策略发生变化时，同一集群实例内的旧授权立即失效。宿主在启动或停止完成后确认本次变更。只有 `beginTakeover` 记录的运维人员能成功调用 `endTakeover`。部署方负责传入经过认证的运维人员身份。`beginTakeover` 返回租约标识和到期时间，外部控制器可将其传给 `renewTakeover` 或 `endTakeover`，用于隔离旧交接。

`FileTakeoverCommandStore.save` 会在文件锁内按 `intentId` 对记录执行 upsert。不同宿主的独立快照会保留彼此的 intent，已经进入终态的命令也不会被较旧的非终态快照回退。文件位于共享路径时，存储使用锁的 `crossHost` 模式，不会根据其他 PID 命名空间中的 PID 删除锁。远端持有者崩溃后可能在 `FILE_LOCK_TIMEOUT` 之前阻塞写入，需要运维人员或恢复服务清理锁。主机不共享可信文件系统时仍需要接入共享持久化服务。

运维方可以调用 `inspectLock()` 获取当前锁记录和 fingerprint。确认记录中的持有者已经停止后，把该记录传给 `clearLock(record)`，由精确记录清理协议处理，并返回 `removed`、`unchanged` 或 `contended`。它不会根据 PID、mtime 或 TTL 推断失效。

`FileResourceCoordinator` 接受不透明的资源容量，并串行化多个本地进程的预留。未续租的占用会过期，旧 owner epoch 与隔离令牌会被拒绝，成功成本会提交，失败或拒绝的成本会释放。`CasResourceCoordinator` 增加持久化 revision 读取和预留准入 compare-and-swap，`HttpResourceCoordinator` 通过服务端权威时钟暴露这项扩展。跨主机交接必须显式转移 held reservation，再由新宿主结算。运行时检查点会持久化未决预留身份以及待执行的 commit 或 release 决策，对账会先尝试 recover，再尝试 transfer，确认完成前不会放行新的资源消耗动作。HTTP 边界需要部署方认证，游戏服务还必须在接收命令前比较可选的 dispatch fence 与当前 owner。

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
| [`src/resource.ts`](src/resource.ts) | 文件型 `ResourceCoordinator`、资源文档校验与原子预留存储 |
| [`src/resource-remote.ts`](src/resource-remote.ts) | 服务端权威资源协调的 HTTP 客户端与框架无关处理器 |
| [`src/takeover-store.ts`](src/takeover-store.ts) | 外部接管恢复使用的原子命令账本 |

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

- CLI 会串行执行本机的修改操作。直接调用 `storage.ts` 时需自行协调并发写入。
- `FileResourceCoordinator` 使用 `crossHost` 模式的文件锁，因此要求参与方位于支持原子独占创建的同一可信文件系统。远端持有者崩溃后可能在 `FILE_LOCK_TIMEOUT` 之前阻塞写入，需要运维人员清理锁。主机不共享该文件系统时应使用 `HttpResourceCoordinator` 或其他共享实现。需要对旧快照做失败即停的准入判断时，调用 `reserveAtRevision`。部署认证、服务可用性与游戏侧 dispatch fence 校验仍由外层负责。
- **审计数组持续增长**：每次变更都会直接向单个 JSON 文档内的 `FleetDocument.audit` 追加条目，未内置压缩（compaction）、轮转或裁剪机制。
- 启用 CLI 监控后，用 [`game-agent fleet status`](../../../docs/subsystems/fleet.zh.md) 确认本机控制权交接。最近一条相关审计记录的位置决定授权修订号，因此需保留完整的审计历史。`AgentProfile.account` 保存不透明的账号引用。
- **灰度发布仅向上兼容版本**：`effectiveTreeVersion` 仅在 `policy.targetVersion > agent.tree.version` 时升级版本；若需回滚，必须更新已固定版本的档案或重新发布更高版本号的模板。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
