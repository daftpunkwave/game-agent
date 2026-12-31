# 集群管理子系统

[English](fleet.md) | 中文

[`@game-agent/fleet`](../../packages/fleet/fleet/README.zh.md) 以纯文本可 diff 的 `game-agent.fleet/v1` JSON 文档管理大规模 agent（智能体）群体，不在文档中硬编码具体游戏运维指令或账号密钥。

## 数据模型（`model.ts`）

| 实体 | 核心字段 | 约定 |
|---|---|---|
| `AgentProfile` | `agentId`、`displayName`、`realm`（`region`、`server`）、`account`、`tree`（`templateId`、`version`）、`persona`（`risk`、`language`、`messagesPerDay`、`goals`）、`schedule`、`spending`、`status`、`takeover` | 生命周期涵盖 `active`、`paused`、`takeover`、`released`；新的接管记录包含租约标识和到期时间；`account` 仅为外部引用，绝不存储明文密钥 |
| `TreeTemplateRecord` | `templateId`、`version`、`definition` | 一经 `publishTemplate` 发布即不可变，并强制经过 `validateTreeDefinition` 校验 |
| `RolloutPolicy` | `pinned` 或 `{ kind: 'staged', targetVersion, percent }` | `rolloutBucket(agentId)` 对 `agentId` 计算 32 位 FNV-1a 哈希（`0..99`），确保灰度升级分桶稳定可复现 |

## 运维操作（`fleet.ts` 与 `storage.ts`）

- **原子文件持久化**：`loadFleetDocument` 拒绝不匹配的格式（`INVALID_FLEET_FILE`），`saveFleetDocument` 通过 `@game-agent/atomic-write` 以 `0o600` 文件权限与 `0o700` 目录权限原子落盘。`FileTakeoverCommandStore.save` 会在文件锁内按 `intentId` upsert 命令记录，保留不同宿主的独立快照和已进入终态的命令。共享文件系统使用 `crossHost` 锁模式，避免根据 PID 删除失效锁，因此远端持有者崩溃后可能需要运维清理。`inspectLock()` 与 `clearLock(record)` 提供不依赖 TTL 的精确记录维护接口。
- **全量审计记录**：所有变更方法（`create`、`release`、`pause`、`resume`、`beginTakeover`、`endTakeover`、`adjustSpending`、`publishTemplate`、`setRollout`）均会按注入 `Clock` 记录操作者（operator）审计条目。
- CLI 在读取、修改、保存期间持有本地写锁。直接使用存储 API 的调用方需自行串行化写入。
- `FileResourceCoordinator` 为不透明动作成本提供通用的同一文件系统预留存储，使用跨主机安全的文件互斥、owner epoch、隔离令牌、续租、确认成功后提交、失败后释放，并为 `CasResourceCoordinator.reserveAtRevision` 持久化 revision。远端写者崩溃后可能留下 `FILE_LOCK_TIMEOUT`，直到锁被清理。`HttpResourceCoordinator` 使用服务端权威时钟暴露 owner fence 与 revision CAS。新 owner 必须显式转移旧 owner 的 held reservation 后才能结算。游戏服务仍负责执行可选 dispatch fence 的校验。

## 确认本机控制权交接

在 [`game-agent run`](../../apps/cli/README.zh.md) 中配置同一份集群文件、智能体 ID 和账号引用。每个监控进程独占一个智能体和账号，直至退出。批量创建时，所有档案会复制同一个账号引用。若要同时运行多个智能体，请使用不同的账号引用分别创建。

监控进程每隔 `fleet.pollMs` 毫秒检查一次文档，默认为 1,000，可设为 100 至 60,000。变更写入成功后，生效时间还取决于轮询间隔和在途任务处理耗时。

```sh
game-agent fleet takeover --file fleet.json --agent worker --operator ops
game-agent fleet status --file fleet.json --agent worker --json
game-agent fleet handback --file fleet.json --agent worker --operator ops
```

人工操作账号前，需等待 `confirmed: true`、`applied.status: "takeover"` 和 `applied.connected: false` 同时成立。宿主会先撤销派发权限，等待本地决策和已发送指令处理完毕，再断开连接。租约持有人可用 `handback` 交还控制权。宿主会重新连接并观察游戏，然后确认已恢复自动控制。回执只反映本机控制权，游戏服务器仍可能完成已受理的动作。

`status` 在回执有效且匹配时返回 0，变更尚未确认时返回 1，用法或运行错误时返回 2。可比较 `desired` 与 `applied`，并查看 `reason`。回执必须与档案、修订号、PID 和两把锁的标识一致，有效期为五秒与三倍轮询间隔中的较大值。监控实例在派发前检查两把锁。即使 PID 复用，失去控制权的旧实例也无法覆盖新实例的回执或删除其锁。刷新失败后，宿主会阻止新指令派发，直到检查通过。追踪记录中的 `fleet.applied` 包含行为树版本与修订号，故障事件名会注明失败阶段，如 `fleet.read.failed`。

请保留完整审计历史。文件协调器要求参与方使用支持原子独占创建的同一可信目录，跨主机锁模式不会根据本机 PID 自动接管。部署方负责认证运维人员和游戏账号。CLI 记录操作者名称并比对账号引用。跨主机 ownership 可以使用 HTTP 协调器或其他共享实现，游戏服务必须在接收命令前执行 dispatch fence 校验。
