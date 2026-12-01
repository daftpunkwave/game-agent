---
description: "Windows ACL 写限制沙箱库包（WRITE_RESTRICTED 令牌、能力 SID 授权、独立运行器入口与 ACL 诊断 skill），供 sandbox-local 消费。"
kind: "package-library"
---

# @game-agent/sandbox-windows-acl

[English](README.md) | 中文

## 概述

`@game-agent/sandbox-windows-acl` 使用 Win32 `WRITE_RESTRICTED` 令牌、低完整性标签（Low mandatory integrity label）与能力 SID 目录 ACL 授权实现 Windows 写限制沙箱。调用方可以直接实例化 `AclSandbox`、通过 `AclWriteGrant` 预先物化常驻工作区与可撤销临时目录授权、启动独立的 `./runner` CLI（命令行界面）包装器，或调用 `registerAclDiagnosisSkill()` 注册内置 `diagnose-windows-sandbox-acl` skill（技能）。每次 Win32 API 失败都会抛出 `Win32Error` 或 `AggregateError`，绝不放行无沙箱子进程。本库仅限制文件写入；读取、网络与控制台隔离不在 Win32 受限令牌语义范围内。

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

在 `@game-agent/sandbox-local`（或 Win32 沙箱测试夹具）中使用 `@game-agent/sandbox-windows-acl` 准备能力 SID、应用目录 DACL 并启动 `WRITE_RESTRICTED` 子进程。

### 何时选用

在 Windows（`win32`）宿主机上需要在不依赖容器或管理员提权的情况下将子进程约束在 `read-only` 或 `workspace-write` 目录白名单（whitelist）内时选用本库。常规 kernel（插件内核）部署应挂载 `@game-agent/sandbox-local`，而非直接调用 `AclSandbox`。

### 调用入口

传入 `AclSandboxOptions`（在 `workspace-write` 下传入互异的 `workspaceWriteSid()` 与 `tempWriteSid()`）构造 `AclSandbox`，依次执行 `await sandbox.init()`、`sandbox.spawn()`、等待结束，并在子进程退出后调用 `sandbox.dispose()`；Win32 API 失败会在 `init()` 与 `spawn()` 中快速失败。

```ts
import { AclSandbox, tempWriteSid, workspaceWriteSid } from '@game-agent/sandbox-windows-acl'

const workspace = 'C:\\work\\project'
const tempDir = 'C:\\temp\\session-1'
const sandbox = new AclSandbox({
  mode: 'workspace-write',
  writableDirs: [workspace],
  tempDir,
  writeSid: workspaceWriteSid(workspace),
  tempWriteSid: tempWriteSid(tempDir),
})

await sandbox.init()
const child = sandbox.spawn({ command: 'cmd.exe', args: ['/c', 'echo ok'] })
const result = await child.wait()
sandbox.dispose()
```

`manageDacls: false` 的托管复用模式与 `./runner` 参数契约详见 [`src/index.ts`](src/index.ts)、[`src/runner.ts`](src/runner.ts) 与 [`src/grant.ts`](src/grant.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本库通过 `koffi` 在 `@game-agent/win32-process` 之上加载 Win32 `advapi32` / `kernel32` 绑定，并显式校验每次系统调用的返回值。

### 设计要点

- **能力 SID 与 DACL 复用**：[`src/workspace-sid.ts`](src/workspace-sid.ts) 基于规范化工作区路径派生确定性的 `S-1-4-x-y` `workspaceWriteSid`，并为私有临时目录派生独立的 `S-1-4-x-y-1` `tempWriteSid`；[`src/acl.ts`](src/acl.ts) 授予能力写 ACE、在 `World` 上拒绝环境继承的 `FILE_DELETE_CHILD`、设置低完整性禁向上写标签，并在匹配 ACE 已存在时跳过全树重传播。
- **受限令牌构造**：[`src/token.ts`](src/token.ts) 构造包含登录 SID 与 `World`（剔除 `Authenticated Users`、`INTERACTIVE` 与 `LOCAL`）以及 `workspace-write` 能力 SID 的 `WRITE_RESTRICTED` + `DISABLE_MAX_PRIVILEGE` + `LUA_TOKEN` 令牌，设置低完整性并调整默认 DACL 以使管道 stdio 句柄正常创建。
- **独立运行器（`./runner`）**：[`src/runner.ts`](src/runner.ts) 解析 `--workspace`、`--temp`、`--mode`、可选 `--write-sid` + `--temp-write-sid` 与 `-- <argv>`，将 `TMP`/`TEMP` 指向私有临时目录，按需转发控制 FD、完整透传 32 位退出码，并在运行器侧失败时向 stderr 打印 `windows-acl-run: <detail>` 后以状态码 `127` 退出。
- **内置诊断 skill**：[`src/acl-skill.ts`](src/acl-skill.ts) 将 `assets/diagnose-windows-sandbox-acl/` 复制到私有临时目录，使 PowerShell 即使在打包产物中也能执行诊断脚本。

### 源码导航

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `AclSandbox` 类与包公开导出入口 |
| [`src/runner.ts`](src/runner.ts) | `@game-agent/sandbox-local` 调用的 `./runner` CLI 包装器 |
| [`src/grant.ts`](src/grant.ts) | `AclWriteGrant` 常驻工作区授权与可撤销临时 ACE 生命周期管理 |
| [`src/acl.ts`](src/acl.ts) | `grantWrite()`、`revokeWrite()`、`buildLowLabelAcl()` 与文件锁辅助函数 |
| [`src/token.ts`](src/token.ts) | `createRestrictedToken()`、`restrictTokenIntegrity()` 与 `setTokenDefaultDaclGrant()` |
| [`src/workspace-sid.ts`](src/workspace-sid.ts) | 确定性的 `workspaceWriteSid()` 与 `tempWriteSid()` 派生函数 |
| [`src/path-boundary.ts`](src/path-boundary.ts) | `isTempRootInsideWorkspace()`、`assertTempRootOutsideWorkspace()`、`assertPrivateTempDisjoint()` |
| [`src/spawn.ts`](src/spawn.ts) | 管道与继承 stdio 的 Win32 子进程派生封装 |
| [`src/ffi.ts`](src/ffi.ts) | 扩展 `@game-agent/win32-process` 的惰性 `koffi` Win32 绑定 |
| [`src/win32-abi.ts`](src/win32-abi.ts) | Win32 访问掩码、SID 常量与结构体偏移量 |
| [`src/acl-skill.ts`](src/acl-skill.ts) | `ACL_DIAGNOSIS_SKILL` 与 `registerAclDiagnosisSkill()` |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [沙箱分组总览](../README.zh.md) — 沙箱 seam、策略与平台运行器总览。
- [`@game-agent/sandbox-local`](../sandbox-local/README.zh.md) — 消费 `AclWriteGrant`、`workspaceWriteSid`、`./runner` 与 `registerAclDiagnosisSkill`。
- [`@game-agent/win32-process`](../../subprocess/win32-process/README.zh.md) — 本包扩展的共享 Win32 进程与 Job Object 绑定。
- [`@game-agent/skill`](../../skill/skill/README.zh.md) — `registerAclDiagnosisSkill` 使用的 skill 提供方接口。

-----

<a id="model-experience"></a>
## 模型体验

间接影响，通过 `@game-agent/sandbox-local` 作用：在存在 `ctx.skills` 时调用 `registerAclDiagnosisSkill(ctx)` 会暴露内置 `diagnose-windows-sandbox-acl` skill（`assets/diagnose-windows-sandbox-acl/SKILL.md`），用于排查非预期的 Windows ACL 拒绝问题。

#### KV Cache 影响

本库自身无直接影响；仅当在 Windows 上挂载 `ctx.skills` 并通过 `@game-agent/sandbox-local` 注册该技能时，会向技能目录增加一条静态内置 skill 摘要。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts) 与 [`src/runner.ts`](src/runner.ts) 源码验证的当前限制如下：

- `WRITE_RESTRICTED` 令牌仅限制文件写入；文件读取、网络连接与进程可见性不受限制，且 NTFS 硬链接可将已授权工作区文件别名映射至外部路径。
- 受限子进程必须共享宿主控制台；使用 `CREATE_NO_WINDOW` 或 `CREATE_NEW_CONSOLE` 启动会因 `STATUS_DLL_INIT_FAILED` 失败，且带有外部 AppContainer 包 ACE（`S-1-15-2-*`）的目录在低完整性下无法读取。
- 可写目录与私有临时目录必须归调用方所有（具备 `WRITE_DAC` / `WRITE_OWNER`），且 `tempDir` 必须与可写目录严格不相交（`assertPrivateTempDisjoint`、`assertTempRootOutsideWorkspace`）。
- 工作区根目录 ACE 会作为复用缓存长期保留在磁盘上（`dispose()` 仅撤销临时授权；当 `manageDacls: false` 时完全交由调用方管理）。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
