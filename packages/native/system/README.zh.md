---
description: "通过 Koffi 调用非阻塞 POSIX flock(2) 独占锁，并定位与探测 Linux Landlock 启动器。"
kind: "package-library"
---

# @game-agent/native-system

[English](README.md) | 中文

## 概述

`@game-agent/native-system` 提供两个专用子路径接口：`./flock` 通过 `koffi` 对已打开的文件描述符执行非阻塞 POSIX `flock(2)` 独占加锁；`./landlock-run` 定位随包分发的 Linux Landlock 启动器、拼装路径授权参数（`grantArgs`）并探测内核 Landlock 可用性与强制能力，而不让上层直接依赖底层 FFI 细节。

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

当沙箱实现或文件锁组件（如 `@game-agent/sandbox-local`、`@game-agent/atomic-write`）需要底层 OS 原语时使用本包。该包未设置根导出 `.` 与 kernel（插件内核）插件入口，调用方须显式导入 `./landlock-run` 或 `./flock`。

### 入口点

从已声明的子路径 [`src/landlock-run.ts`](src/landlock-run.ts) 或 [`src/flock.ts`](src/flock.ts) 导入所需能力：

```ts
import { launcherPath, grantArgs, probe } from '@game-agent/native-system/landlock-run'
import { tryLockExclusive } from '@game-agent/native-system/flock'

const enforcement = await probe()
await tryLockExclusive(fd)
```

`probe()` 返回结构化的 `LandlockEnforcement` 探测结果（`launcherPath` 与 `grantArgs` 用于解析 `LAUNCHER_BIN` 及授权参数）；`tryLockExclusive(fd)` 在成功拿到独占锁时兑现，并在竞争冲突（`EWOULDBLOCK`）或不支持的平台上拒绝。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`src/flock.ts` 在 POSIX 宿主上经由 `koffi` 动态绑定 libc 的 `flock(int fd, int operation)`，避免每次加锁派生外部进程；`src/landlock-run.ts` 基于模块位置解析辅助可执行文件，构造只读/读写路径授权参数并在探测时保留退出码 `LAUNCHER_FAILURE_EXIT` 以准确反映 Landlock 隔离状态。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/flock.ts`](src/flock.ts) | 基于 `koffi` 的非阻塞 POSIX 独占 `flock(2)` 封装 |
| [`src/landlock-run.ts`](src/landlock-run.ts) | 导出 `LAUNCHER_BIN`、`LAUNCHER_FAILURE_EXIT`、`launcherPath`、`grantArgs` 与 `probe` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`native/`](../README.zh.md) — 包分组概览。
- [`@game-agent/sandbox-local`](../../sandbox/sandbox-local/README.zh.md) — 在 Linux 沙箱链路中消费 `landlock-run`。
- [`@game-agent/atomic-write`](../../util/atomic-write/README.zh.md) — 原子写入与文件锁基础设施。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/native-system` 仅在宿主机操作系统描述符与本地沙箱辅助程序层级运行，不涉及提示词或工具定义。

#### KV Cache 影响

本包不产生任何系统提示词或工具 schema，因此对 KV Cache 复用无影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

两个子路径均直接绑定宿主操作系统能力，并受限于运行平台：

- `landlock-run` 仅在支持 Landlock 的 Linux 内核及配套二进制存在时可用，其他操作系统无法启用 Landlock 隔离。
- `flock` 通过 `koffi` 绑定 POSIX `flock(2)`，不支持 Windows 或浏览器运行时。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
