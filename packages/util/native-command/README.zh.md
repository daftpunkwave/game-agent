---
description: "无 shell 的宿主机原生命令执行器、跨平台路径/文本打开器、操作系统文件关联查询、XDG 桌面条目辅助与 WSL 跨界处理。"
kind: "package-library"
---

# @game-agent/native-command

[English](README.md) | 中文

## 概述

`@game-agent/native-command` 为 **game-agent** API 控制器提供无 shell 的宿主机原生操作系统集成能力。`runNativeCommand` 封装 `execFile`，支持 UTF-8 标准流、`AbortSignal` 取消传播以及显式 Windows 启动窗口可见性（`hidden` 或 `visible`）。跨平台辅助函数支持桌面可用性检测（`canOpenNativePath`）、打开路径/关联应用/文本编辑器（`openNativePath`、`openNativeAssociatedPath`、`openNativeTextFile`）、在 Finder/资源管理器/Linux 文件管理器中定位文件（`revealNativePath`），以及查询或启动已注册文件处理程序（`nativeFileApplications`、`openNativeFileApplication`），并在 WSL 下自动通过 `wslpath` 转换路径。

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

当宿主 UI 操作需要打开本地路径、在文件管理器中定位文件或查询系统已注册应用且绝不启动 shell 时（由 `@game-agent/api-session-controller`、`@game-agent/api-settings-controller` 与 `@game-agent/api-workspace-controller` 消费），选用 `@game-agent/native-command`。浏览器安全代码可导入 `@game-agent/native-command/types` 获取 `NativeFileApplication` 与 `parseNativeFileApplications`。本包为纯工具库，不提供 kernel（插件内核）插件接口。

### 入口点

向 `openNativePath`、`revealNativePath` 或 `nativeFileApplications` 传入已鉴权的本地路径与调用方 `AbortSignal`，测试时可通过 `PathOpenerInternals` 注入替身。完整约定见 [`src/index.ts`](src/index.ts) 与 [`src/types.ts`](src/types.ts)。

```ts
import { canOpenNativePath, nativeFileApplications, openNativePath } from '@game-agent/native-command'

const controller = new AbortController()
if (canOpenNativePath()) {
  const apps = await nativeFileApplications('/abs/path/notes.md', controller.signal)
  await openNativePath('/abs/path/notes.md', controller.signal)
}
```

非零退出码或中止信号会导致 Promise 拒绝（Windows `explorer.exe` 在未中止时返回退出码 `1` 除外，表示已委派给桌面进程处理）。`openNativeFileApplication` 会在启动前重新查询注册列表，若应用 ID 未针对该文件注册则抛出错误。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明平台分发、Explorer 路径编码与关联校验机制；公共约定见[使用本包](#use-this-package)。

### 设计概念

所有系统调用均经 `runNativeCommand`（无 shell 的 `execFile`）发出。在 Linux 上，`isWsl` 通过 `WSL_DISTRO_NAME`、`WSL_INTEROP` 或包含 `microsoft` 的 `os.release()` 识别 WSL，并通过 `wslpath -w` 将路径转换为 Windows 桌面路径。`path-opener.ts` 在 macOS（通过 `defaults read` 读取 LaunchServices 的 `https` 包名）与 Linux（`$BROWSER`）上优先使用默认浏览器打开浏览器可渲染文档（`.html`、`.htm`、`.xhtml`、`.svg`），再回退至 `open` / `xdg-open`；Windows 则将经 `explorerTarget` 编码的 `file://` URI（还原非 ASCII UTF-8 转义并转义 `,` 与 `=`）传入 `explorer.exe`。文件关联查询在 Linux 上组合 `gio mime` 与 XDG `.desktop`/图标解析，在 macOS 上通过 JXA 调用 `AppKit` 并按 bundle 与名称去重，在 Windows 上则在 PowerShell 中运行编译好的 COM `SHAssocEnumHandlers` / `IHandler` 查询（路径仅作为数据传递，从不拼接为 PowerShell 表达式）。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共入口，导出执行器、WSL 检测、打开器、文件关联与 XDG 辅助函数 |
| [`src/runner.ts`](src/runner.ts) | `runNativeCommand`（`execFile` 边界）、`NativeCommandRunner` 与线性时间 `trimLineEnds` |
| [`src/host-environment.ts`](src/host-environment.ts) | `isWsl` 与 `HostEnvironmentFacts` |
| [`src/path-opener.ts`](src/path-opener.ts) | `canOpenNativePath`、`nativeFileManager`、`revealNativePath` 与各类 `openNative*` 函数 |
| [`src/file-applications.ts`](src/file-applications.ts) | `nativeFileApplications` 与 `openNativeFileApplication`（含 macOS JXA 查询与启动前重校验） |
| [`src/file-applications-linux.ts`](src/file-applications-linux.ts) | `parseGioMime` 与 `linuxFileApplications` |
| [`src/file-applications-windows.ts`](src/file-applications-windows.ts) | 基于 COM `SHAssocEnumHandlers` 与 `IHandler` 的 `windowsFileApplications` |
| [`src/desktop-entry.ts`](src/desktop-entry.ts) | XDG `.desktop` 与图标查找函数 `desktopEntryFields`、`desktopDataDirectories` 与 `desktopApplicationIcon` |
| [`src/types.ts`](src/types.ts) | 浏览器安全的 `NativeFileApplication` 接口与 `parseNativeFileApplications` 校验器（`./types`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/api-workspace-controller`](../../api/workspace-controller/README.zh.md) — 暴露原生路径打开与文件关联查询的 API 控制器。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/native-command` 为界面控制器执行宿主机桌面打开与关联查询操作，不涉及任何面向模型的提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/native-command` 不产生任何提示词内容或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于桌面操作系统接口与调用方鉴权边界：

- **调用方负责路径访问鉴权**：路径打开与文件关联辅助函数均假定调用方已提前校验当前会话对该本地路径的访问权限。
- **Linux 桌面环境依赖**：在非 WSL 且未设置 `$DISPLAY` 或 `$WAYLAND_DISPLAY` 的无头 Linux 上，`canOpenNativePath()` 返回 `false`；Linux 文件关联查询还依赖 `gio` 与 XDG `.desktop` 文件。
- **Explorer 定位不保证目标高亮**：`revealNativePath` 将 `explorer.exe` 退出码 `1` 视为已成功委派给桌面进程，无法在路径不存在时证明文件已被选中高亮。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
