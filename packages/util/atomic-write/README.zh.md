---
description: "通过独占创建同级临时文件并原子重命名替换文件（writeFileAtomic），以及基于 PID 探测的跨进程写锁（withFileLock）。"
kind: "package-library"
---

# @game-agent/atomic-write

[English](README.md) | 中文

## 概述

`@game-agent/atomic-write` 为 **game-agent** 的配置、凭证、集群（fleet）与启动存储提供原子文件替换（`writeFileAtomic`）、跨进程写序列化（`withFileLock`）和显式锁维护（`inspectFileLock`、`clearFileLock`）。`writeFileAtomic` 先以独占创建（`wx`）及显式权限位写入带随机后缀的同级临时文件，再将其重命名覆盖目标文件，使读操作保持无锁。`withFileLock` 通过 `<filename>.lock` 同级文件串行化「读-改-写」周期，在本机模式下可在记录的持有者 PID 退出后接管锁。共享可信文件系统的调用方可以设置 `crossHost: true`，禁用本机 PID 接管并保持跨 PID 命名空间的互斥。`FileTakeoverCommandStore` 与 `FileResourceCoordinator` 已使用该模式。本包不包含 `fsync` 落盘保障。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

### 适用场景

当持久化关键文件（`@game-agent/app-boot`、`@game-agent/config-editor`、`@game-agent/credentials-local`、`@game-agent/fleet`、`@game-agent/llm-messages`）时选用 `@game-agent/atomic-write`，以确保并发读操作不会读到半写内容，并发写操作也不会互相覆盖。本包是纯工具库，不提供 kernel（插件内核）插件接口。

### 入口点

在「读-改-写」操作外层包裹 `withFileLock`，并在提交阶段调用 `writeFileAtomic` 显式传入 `mode` 权限位。完整选项与错误约定见 [`src/index.ts`](src/index.ts)。

```ts
import { withFileLock, writeFileAtomic } from '@game-agent/atomic-write'

await withFileLock('/path/to/state.json', async () => {
  await writeFileAtomic('/path/to/state.json', '{"ok":true}\n', { mode: 0o600, dirMode: 0o700 })
})
```

`writeFileAtomic` 在重命名完成后返回，并在失败时清理临时文件。`withFileLock` 返回 `operation` 的执行结果并在 `finally` 中移除 `<filename>.lock`；若锁竞争超过 `waitMs`（默认 `2000` ms），则抛出 `FileLockError`（`code: 'FILE_LOCK_TIMEOUT'`）。

只要锁文件可能被其他主机观察，就应设置 `crossHost: true`。该模式不会根据本机 PID 探测结果删除竞争中的锁，因此远端持有者崩溃后需要运维人员或更高层恢复协议清理锁。超时比猜测远端进程已经退出更安全。

需要执行显式运维恢复时，先调用 `inspectFileLock(filename)` 并保留返回的完整 `record`。确认持有者确实不再活动后，把该记录原样传给 `clearFileLock(filename, record)`。清理会在独立的共享文件系统互斥锁下再次校验记录，并返回 `removed`、`unchanged` 或 `contended`。它不会根据 PID、mtime 或 TTL 推断失效，清理失败时会保留目标锁。

长期运行的写入方使用 `withFileLease`。每次获取租约时，系统将 PID 和新的随机标识写入 `<filename>.lock`。若已有持有者，系统立即抛出 `FileLockError`。请在 `lease.runIfOwned` 内执行每次短时提交。持有者变更后，该方法跳过提交并返回 `undefined`。租约获取、提交与清理共用 `<filename>.lock.lock` 短时锁。用 `holdsFileLease(filename, pid, token)` 可同步检查持有者身份。锁文件缺失或不可读时，该函数会抛出异常。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明原子提交、Windows 重试与失效锁接管机制；公共约定见[使用本包](#use-this-package)。

### 设计概念

`writeFileAtomic` 会创建父目录（`mkdir` 配合可选 `dirMode`），使用 `'wx'` 标志与 `options.mode` 打开 `<filename>.<12-hex>.tmp`（防止符号链接跟随并避免 `chmod` 竞态），随后重命名覆盖 `filename`。在 Windows 上，`renameAtomicTemp` 会对瞬态 `EACCES`、`EBUSY` 与 `EPERM` 错误执行指数退避重试（`20` ms 至 `200` ms，最多 `8` 次）。`withFileLock` 以 `mode: 0o600` 和 `'wx'` 标志向 `<filename>.lock` 写入 `${process.pid} ${randomToken}\n`，通过 `EEXIST` 或经 `lstat` 确认的 Windows `EPERM` 判定锁竞争，并且只在 `crossHost` 为 false 时使用 `process.kill(pid, 0)` 探测持有者进程。本机模式在 `ESRCH` 证明原进程已退出后，通过基于记录 SHA-256 命名的 `.takeover-<hash>` 认领文件串行接管，再清理旧锁。跨主机模式会等待锁或返回 `FILE_LOCK_TIMEOUT`。`clearFileLock` 通过 `<filename>.lock.cleanup.lock` 串行化运维操作，重新校验期望记录后只删除该记录。释放锁的写者也会先比对完整记录，因此旧持有者不会删除 successor 的锁。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 原子写入、PID 锁、写入租约与持有者身份检查 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/error`](../error/README.zh.md) — `FileLockError` 继承的 `GameAgentError` 基类。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/atomic-write` 仅处理文件系统原子替换与写锁协调，不生成面向模型的提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/atomic-write` 不产生任何面向模型的提示词段落或工具定义。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于宿主机操作系统语义与刻意保持轻量的锁协议：

- **无 `fsync` 崩溃持久化保障**：`rename` 前后均不对替换文件或其父目录调用 `fsync`，且 Windows 不强制执行 POSIX 仅限所有者的 `mode` 权限位。
- **本机失效锁恢复**：默认模式通过本机 `process.kill(pid, 0)` 探测锁持有者，因此要求参与方使用同一宿主机 PID 命名空间。若旧 PID 被另一存活进程复用，也不会自动接管。
- **共享文件系统模式**：当写者运行在不同主机或 PID 命名空间时设置 `crossHost: true`。原子 `wx` 锁可以继续保证这些写者互斥，但由于本机探测无法证明远端进程已退出，该模式禁用失效锁接管。远端持有者崩溃后，需要运维人员或更高层恢复协议清理锁，其他写者才能继续。
- **显式清理证明**：`clearFileLock` 要求传入 `inspectFileLock` 返回的完整记录。记录不匹配时保持原锁，清理互斥竞争时返回 `contended`，删除错误使用 `FILE_LOCK_CLEANUP_FAILED` 并保留目标锁。
- **清理互斥恢复**：运维清理进程崩溃后可能留下 `<filename>.lock.cleanup.lock`。可以调用 `inspectFileLock` 并传入 `filename + ".lock.cleanup"` 检查该互斥锁，再在重试原始清理前清理其完整记录。
- **加锁前父目录必须存在**：与自动递归建目录的 `writeFileAtomic` 不同，`withFileLock` 要求目标文件的父目录已预先存在。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
