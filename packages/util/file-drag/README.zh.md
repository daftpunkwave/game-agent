---
description: "共享导出文件名清洗（resolveDragFileName）、浏览器拖拽令牌常量与原生 DesktopFileDrag 句柄契约。"
kind: "package-library"
---

# @game-agent/util-file-drag

[English](README.md) | 中文

## 概述

`@game-agent/util-file-drag` 定义浏览器界面与桌面宿主之间共享的文件拖拽导出契约。本包导出 `FILE_DRAG_TOKEN_TYPE`（`'application/x-game-agent-file'`）、名义标记的原生句柄（`FileDragHandle`、`FileDragRequestId`）、`DesktopFileDrag` / `DesktopFileSource` 接口（仅接受 `bytes` 或可校验 `resource` 地址，不接受原始渲染进程文件系统路径），以及用于生成平台安全导出文件名的 `resolveDragFileName`。`resolveDragFileName` 会清洗非法字符、为 Windows 保留设备名添加前缀、依据 `mime` 补全或修正扩展名，并强制限制 UTF-8 文件名不超过 `255` 字节。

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

当客户端拖拽界面或桌面端主进程拖拽处理器需要共享传输令牌类型、字节/资源拖拽描述符或清洗后的导出文件名时，选用 `@game-agent/util-file-drag`。本包为纯契约与辅助函数库，不提供 kernel（插件内核）插件接口。

### 入口点

传入 `{ name, mediaType, outputExtension? }` 调用 `resolveDragFileName` 生成安全文件名，并依据 `DesktopFileDrag` 类型实现原生拖拽处理器。精确类型定义见 [`src/index.ts`](src/index.ts)。

```ts
import { FILE_DRAG_TOKEN_TYPE, resolveDragFileName } from '@game-agent/util-file-drag'

const filename = resolveDragFileName({
  name: 'CON:report',
  mediaType: 'text/plain; charset=utf-8',
}) // '_CON_report.txt'
```

省略 `name` 时 `resolveDragFileName` 默认取 `'file'`；当 `mime` 识别到更匹配的首选后缀时会替换冲突扩展名，未知 MIME 类型则不会拒绝传入名称。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明文件名清洗规则与句柄边界；公共约定见[使用本包](#use-this-package)。

### 设计概念

`resolveDragFileName` 将 `[<>:"/\\|?*\x00-\x1f]` 替换为 `_`，去除首尾点号与空格，为空时回退至 `'file'`。随后剥离 MIME 参数并查询 `mime.getExtension` 与 `mime.getAllExtensions`：显式 `outputExtension` 优先；若无后缀或现有后缀与声明类型冲突且 `mime` 给出首选扩展名，则采用 MIME 扩展名；未知 MIME 则保留原后缀。Windows 保留名称（`CON`、`PRN`、`AUX`、`NUL`、`COM1`–`9`、`LPT1`–`9` 含上标变体）会加上前缀 `_`，最终借助 `TextEncoder` 在不截断多字节字符的前提下将扩展名限制在 `32` 字节、完整文件名限制在 `255` UTF-8 字节内。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `FILE_DRAG_TOKEN_TYPE`、`FileDragHandle`、`FileDragRequestId`、`DragFileName`、`DesktopFileSource`、`DesktopFileDrag` 与 `resolveDragFileName` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/brand`](../brand/README.zh.md) — 支撑 `FileDragHandle` 与 `FileDragRequestId` 的 `Branded` 类型。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/util-file-drag` 仅处理界面文件拖拽契约与文件名清洗，不涉及任何面向模型的提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/util-file-drag` 不产生任何提示词内容或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于浏览器安全契约边界：

- **仅提供原生拖拽执行契约**：`DesktopFileDrag` 仅定义接口，实际的操作系统拖出实现与临时文件延迟清理位于桌面宿主进程中。
- **255 字节 UTF-8 单段文件名上限**：`resolveDragFileName` 仅将扩展名截断至 `32` UTF-8 字节、完整文件名截断至 `255` UTF-8 字节，不校验父目录拼接后的完整 `MAX_PATH` 限制。
- **未知 MIME 保留调用方后缀**：遇到未收录的 `mediaType` 时保持原后缀不变；若调用方未提供后缀也不会自动附加扩展名。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
