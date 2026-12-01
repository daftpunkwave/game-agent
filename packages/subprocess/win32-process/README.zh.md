---
description: "供 subprocess-local 与 sandbox-windows-acl 消费的共享底层 Win32 进程、命令行转义、CRT stdio 描述符与 Job Object 原语库。"
kind: "package-library"
---

# @game-agent/win32-process

[English](README.md) | 中文

## 概述

`@game-agent/win32-process` 基于懒加载 `koffi` FFI 绑定提供底层 Win32 进程创建、`CreateProcess` 命令行转义、CRT FD-3 控制管道继承与 Job Object 管理原语。`@game-agent/subprocess-local` 消费它实现 Windows Job Object 范围托管，`@game-agent/sandbox-windows-acl` 则扩展其绑定表（`extendWin32ProcessBindings`）用于 `CreateProcessAsUserW` 受限令牌启动。每次受检 Win32 API 失败均抛出携带失败 `api` 名与数字 `win32Code` 的 `Win32Error`（`WIN32_ERROR`）。本包是仅限 Windows 的底层库，不暴露 kernel（插件内核）插件接口。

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

### 何时选用

在 Win32 进程托管或沙箱包（`@game-agent/subprocess-local`、`@game-agent/sandbox-windows-acl`）中，当 Node.js `child_process` 无法满足唤醒前绑定 Job Object、继承 CRT 控制 FD 或扩展 Win32 绑定时选用 `@game-agent/win32-process`。本包不注册任何 kernel 插件。

### 入口用法

通过 `spawnPipedProcess()`、`spawnInheritedJobProcess()` 或 `spawnCurrentTokenJobProcess()` 启动带管道或 Job Object 的进程，通过 `waitForProcessExit()` 等待结束，并通过 `closeHandleChecked()` 释放句柄；Win32 错误抛出 `Win32Error`。完整导出见 [`src/index.ts`](src/index.ts) 与 [`src/process.ts`](src/process.ts)。

```ts
import { closeHandleChecked, spawnPipedProcess, waitForProcessExit } from '@game-agent/win32-process'

const child = spawnPipedProcess({ commandLine: 'cmd.exe /c echo ok' })
const { exitCode } = await waitForProcessExit(child.processHandle)
closeHandleChecked(child.processHandle, 'process')
```

一旦 `CreateProcessW`、`CreateJobObjectW` 或句柄操作失败，`throwLastError()` / `throwWin32()` 会在清理已分配缓冲区与句柄后抛出 `Win32Error`（`code: 'WIN32_ERROR'`）。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **懒加载 `koffi` 绑定**：[`src/koffi.ts`](src/koffi.ts) 与 [`src/ffi.ts`](src/ffi.ts) 仅在按需调用时加载 `koffi`（`kernel32.dll`），确保非 Windows 环境导入零 DLL 加载开销；并通过 `extendWin32ProcessBindings()` 允许 `@game-agent/sandbox-windows-acl` 等兄弟库在共享绑定上下文上追加 Win32 符号。
- **挂起态绑定 Job 启动**：`spawnInheritedJobProcess()` 与 `spawnCurrentTokenJobProcess()` 创建带 `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` 的 Job Object，以 `CREATE_SUSPENDED`、`CREATE_UNICODE_ENVIRONMENT` 与 `STARTF_USESTDHANDLES` 启动进程，在 `ResumeThread` 之前把进程加入 Job，并可选通过 [`src/control-stdio.ts`](src/control-stdio.ts) 传递继承式 FD-3 控制管道。
- **确定性 Windows 参数转义**：`quoteArg()` 与 `buildCommandLine()` 遵循 Microsoft C 运行时 `CommandLineToArgvW` 解析规则（由 `quote.spec.ts` 验证）。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共入口，重导出进程、FFI 与错误原语 |
| [`src/process.ts`](src/process.ts) | `quoteArg()`、`buildCommandLine()`、`spawnPipedProcess()`、Job Object 启动与管道排空 |
| [`src/ffi.ts`](src/ffi.ts) | 懒加载 `kernel32.dll` `koffi` 绑定、`STARTUPINFOW`/`PROCESS_INFORMATION` 编解码与 `extendWin32ProcessBindings()` |
| [`src/abi.ts`](src/abi.ts) | 经验证的 x64 Win32 常量、结构体大小与 Job Object 偏移量 |
| [`src/control-stdio.ts`](src/control-stdio.ts) | `inheritedControlStdio()`，构造传递 FD-3 的 Node/CRT 启动描述符块 |
| [`src/errors.ts`](src/errors.ts) | `WIN32_ERROR` 错误码与 `Win32Error` 错误类 |
| [`src/koffi.ts`](src/koffi.ts) | 通过 `@game-agent/lazy-require` 懒加载 CommonJS `koffi` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [子进程分组概览](../README.zh.md) — 展示 `win32-process` 与 `subprocess`、`subprocess-local` 的分工。
- [`@game-agent/subprocess-local`](../subprocess-local/README.zh.md) — 在 Windows Job Object 运行器中消费 `win32-process`。
- [`@game-agent/sandbox-windows-acl`](../../sandbox/sandbox-windows-acl/README.zh.md) — 扩展 `win32-process` FFI 绑定以启动 `WRITE_RESTRICTED` 令牌进程。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：在 Windows 上通过 `@game-agent/subprocess-local` 与 `@game-agent/sandbox-windows-acl` 以 Job Object 或 ACL 沙箱模式执行命令时起作用。

#### KV Cache 影响

自身无直接影响；`@game-agent/win32-process` 是底层操作系统库，不包含系统提示词或工具定义。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/abi.ts`](src/abi.ts) 与 [`src/ffi.ts`](src/ffi.ts) 中核实：

- 仅限 Windows（通过 `koffi` 调用 `kernel32.dll`），其中 `STARTUPINFOW_SIZE`、`PROCESS_INFORMATION_SIZE` 与 Job Object 结构体偏移量针对 x64 ABI 布局验证。
- 运行时需要在 Windows 上可加载 `koffi` 原生绑定；非 Windows 宿主机仅能导入类型与纯函数辅助工具（`quoteArg`），无法调用 FFI 启动函数。
- 当进程本身已位于外层 Job 内时，`spawnCurrentTokenJobProcess()` 与 `probeCurrentTokenJobSupport()` 依赖 Windows 8 / Server 2012 及以上版本的嵌套 Job Object 支持。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
