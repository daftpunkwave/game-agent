---
description: "LocalSandboxProvider 提供方，跨 Linux（bwrap/Landlock）、macOS（Seatbelt）与 Windows（ACL 受限令牌运行器）实现 ctx.sandbox。"
kind: "package-reference"
---

# @game-agent/sandbox-local

[English](README.md) | 中文

## 概述

`@game-agent/sandbox-local` 实现 `ctx.sandbox` 服务（`LocalSandboxProvider`），用于在 `read-only` 或 `workspace-write` 策略下约束本地子进程。它按平台选择运行器链（Linux 为 `bwrap` 后接 `landlock-run`，macOS 为 `sandbox-exec` Seatbelt，Windows 为 `windows-acl` 运行器），仅在多候选平台中探测一次，或使用显式配置的 `runnerCommand` 覆盖链。在 Windows 上，它会物化常驻工作区 ACL 授权与可撤销的会话私有临时目录能力，并注册 `diagnose-windows-sandbox-acl` 技能。当无可用运行器或准备失败时，提供方直接抛出 `SandboxUnavailableError` 或 `SandboxPreparationError` 快速失败，绝不退化为无沙箱运行。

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

在任何需要 `ctx.sandbox` 的本地 profile 或 kernel（插件内核）上下文中挂载 `@game-agent/sandbox-local`。

### 何时选用

当子进程与 Shell 工具直接在本地宿主机操作系统上运行时，挂载 `@game-agent/sandbox-local`。若命令运行在远程环境或需要超出宿主机文件隔离之外的网络与进程命名空间隔离，请改用容器、微虚拟机或远程沙箱提供方。

### 最小配置

`@game-agent/base` 以空默认配置挂载 `@game-agent/sandbox-local` 以自动启用平台运行器链；仅在自定义 `runnerCommand` 时需配套提供 `runnerFailureSignatures`：

```yaml
- id: sandbox
  name: '@game-agent/sandbox-local'
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `runnerCommand` | `string[]` | `[]` | 自定义包装器 argv 前缀，覆盖平台链选择与探测；声明 `'full'` 强制级别并追加兼容 `bwrap` 的配置参数。 |
| `runnerFailureSignatures` | `string[]` | `[]` | 识别运行器在命令启动前拒绝执行的单行大小写不敏感 stderr 子串；`runnerCommand` 非空时必填，为空时禁止配置。 |
| `probeTimeoutMs` | `number` | `5000` | 单次运行器功能探测的毫秒级正有限超时时间。 |

`Config`、`SandboxInternals` 与各平台配置生成器详见 [`src/index.ts`](src/index.ts) 与 [`src/profiles.ts`](src/profiles.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

`LocalSandboxProvider` 在实例生命周期内缓存一次平台运行器裁决结果，并将后端专属的 `denialSignatures` 与 `runnerFailureRules` 附着在每次 `ConfinedArgv` 返回值上。未构建的 Windows 运行器启动会固定 tsx 加载器、工作区源码导出条件和 TypeScript 配置，不依赖目标 cwd 或环境；已构建的 JavaScript 运行器保持纯 Node 解析。导出入口解析到已存在的 TypeScript 源码时，不会仅因文件存在就将其视为已构建产物。

### 设计理念

- **平台链与探测仲裁**：`PLATFORM_CHAINS` 定义 `linux: ['bwrap', 'landlock']`、`darwin: ['seatbelt']` 与 `win32: ['windows-acl']`；单候选平台跳过探测直接使用 `STATIC_ENFORCEMENT`，Linux 按顺序先探测 `bwrap`（`'full'`），失败后回退至 `@game-agent/native-system/landlock-run`（`'full'` 或按 ABI 上报 `'partial'`）。
- **配置文件构建**：[`src/profiles.ts`](src/profiles.ts) 为 `bwrap` 生成只读根绑定与 `--tmpfs /tmp` 及 `workspaceWritableRoots()`，为 Landlock 生成 `landlockGrantArgs`，为 Seatbelt 生成 `(deny file-write*)` 与 `writableRoots()` 子路径授权规则。
- **Windows ACL 生命周期**：对于 `win32` 上带会话归属的 `workspace-write` 调用，`materializeAclGrant()` 先校验 `isTempRootInsideWorkspace`，再为每个工作区物化一次常驻 `workspaceWriteSid` 授权（`AclWriteGrant`），为每个活跃会话/工作区组合创建随机私有临时目录并附加 `tempWriteSid`，向 `@game-agent/sandbox-windows-acl/runner` 传入 `--write-sid` 与 `--temp-write-sid`；在提供方 dispose（资源释放）时撤销临时 ACE 并删除私有临时目录，同时保留常驻工作区 ACE 作为复用缓存。

### 源码导航

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `LocalSandboxProvider`、`Config`、平台探测、Windows ACL 授权管理与快速失败 `confine()` |
| [`src/profiles.ts`](src/profiles.ts) | `bwrapProfileArgs()`、`landlockProfileArgs()` 与 `seatbeltProfileArgs()` 构建器 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [沙箱分组总览](../README.zh.md) — 沙箱 seam、策略与平台提供方概览。
- [`@game-agent/sandbox`](../sandbox/README.zh.md) — 定义 `SandboxProvider` seam、`SandboxUnavailableError` 与 `SandboxPreparationError`。
- [`@game-agent/sandbox-windows-acl`](../sandbox-windows-acl/README.zh.md) — `win32` 平台使用的 Windows `WRITE_RESTRICTED` 令牌、运行器与 ACL 诊断 skill（技能）。
- [`@game-agent/sandbox-policy`](../sandbox-policy/README.zh.md) — 解析 `ctx.sandbox` 调用方所消费的按次 `SandboxExecutionPolicy`。

-----

<a id="model-experience"></a>
## 模型体验

间接影响，通过 `@game-agent/subprocess`、`@game-agent/shell` 以及（在 Windows 上）`registerAclDiagnosisSkill` 作用：`LocalSandboxProvider` 包装工具子进程命令，并在 `ctx.skills` 可用且未设置 `runnerCommand` 时注册内置的 `diagnose-windows-sandbox-acl` skill。

#### KV Cache 影响

在非 Windows 平台或未挂载 `ctx.skills` 时无影响；在挂载了 `ctx.skills` 且未配置自定义 `runnerCommand` 的 Windows 环境中，注册 `diagnose-windows-sandbox-acl` 会向技能目录增加一条静态内置 skill 摘要。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts) 源码验证的当前限制如下：

- 未列入 `PLATFORM_CHAINS` 且未配置 `runnerCommand` 的平台将在 `confine()` 时直接抛出 `SandboxUnavailableError`（`SANDBOX_UNAVAILABLE`）失败。
- 在 Windows（`win32`）上，`windows-acl` 强制级别始终为 `'partial'`：文件读取、网络访问与进程可见性不受限制，NTFS 硬链接可别名指向工作区外文件，受限子进程忽略 `additionalWritableRoots`，且 `tmpdir()` 位于工作区内时会抛出 `SANDBOX_INVALID_TEMP_ROOT`。
- 在 macOS 上 `sandbox-exec` 已被 Apple 标记为废弃，较旧的 Linux Landlock 内核 ABI 也会在 stderr 上报告 `'partial'` 限制级别。
- 配置 `runnerCommand` 时必须同时提供非空单行 `runnerFailureSignatures`，且目标运行器须接受与 `bwrap` 兼容的配置参数格式。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
