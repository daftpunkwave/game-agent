# 集群管理子系统

[English](fleet.md) | 中文

[`@game-agent/fleet`](../../packages/fleet/fleet/README.zh.md) 以纯文本可 diff 的 `game-agent.fleet/v1` JSON 文档管理大规模 agent（智能体）群体，不在文档中硬编码具体游戏运维指令或账号密钥。

## 数据模型（`model.ts`）

| 实体 | 核心字段 | 约定 |
|---|---|---|
| `AgentProfile` | `agentId`、`displayName`、`realm`（`region`、`server`）、`account`、`tree`（`templateId`、`version`）、`persona`（`risk`、`language`、`messagesPerDay`、`goals`）、`schedule`、`spending`、`status`、`takeover` | 生命周期涵盖 `active`、`paused`、`takeover`、`released`；`account` 仅为外部引用，绝不存储明文密钥 |
| `TreeTemplateRecord` | `templateId`、`version`、`definition` | 一经 `publishTemplate` 发布即不可变，并强制经过 `validateTreeDefinition` 校验 |
| `RolloutPolicy` | `pinned` 或 `{ kind: 'staged', targetVersion, percent }` | `rolloutBucket(agentId)` 对 `agentId` 计算 32 位 FNV-1a 哈希（`0..99`），确保灰度升级分桶稳定可复现 |

## 运维操作（`fleet.ts` 与 `storage.ts`）

- **原子文件持久化**：`loadFleetDocument` 拒绝不匹配的格式（`INVALID_FLEET_FILE`），`saveFleetDocument` 通过 `@game-agent/atomic-write` 以 `0o600` 文件权限与 `0o700` 目录权限原子落盘。
- **全量审计记录**：所有变更方法（`create`、`release`、`pause`、`resume`、`beginTakeover`、`endTakeover`、`adjustSpending`、`publishTemplate`、`setRollout`）均会按注入 `Clock` 记录操作者（operator）审计条目。
- **单进程所有权**：存储层不提供跨进程锁；同一时刻应由单一运维进程或 `game-agent fleet` 命令持有集群文档。
