---
description: "流式处理客户端二进制与图片上传并签发提示词绑定暂存回执的服务（ctx.fileUploads）。"
kind: "package-reference"
---

# @game-agent/client-file-upload

[English](README.md) | 中文

## 概述

`@game-agent/client-file-upload` 提供 `ctx.fileUploads` 服务（`FileUploads`），并在 `ctx.connection` 上注册经过鉴权的 `/api/session/uploadFileBinary` 路由。客户端可在发送消息前通过流式 I/O 将大文件或图片直接写入 `ctx.attachments`，拿到暂存的 `FileUploadReceiptId` 回执，再由提示词或命令提交管线确定性绑定或释放。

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

### 何时选择

当 Web 或远程客户端需要将大文件或图片独立于对话 RPC 帧流式上传至 `ctx.attachments`，并在用户提交提示词时再做原子绑定，选用 `@game-agent/client-file-upload`。

### 最小配置

`@game-agent/client-file-upload` 默认导出 `FileUploads`（声明 `inject = ['agents', 'attachments', 'commands', 'connection']`），无需配置字段（`config: {}`）：

```ts
import FileUploads from '@game-agent/client-file-upload'

ctx.plugin(FileUploads)
```

`uploadStream`、`uploadImageStream`、`bindPrompt` 与 `retirePrompt` 定义见 [`src/index.ts`](src/index.ts)，客户端安全的回执类型见 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`handleFileUploadHttp`（`http-route.ts`）校验目标 agent/会话访问权限后将 `FILE_UPLOAD_PATH` 上的原始字节流转交 `FileUploads` 写入 `ctx.attachments`，生成由品牌化 `FileUploadReceiptId` 索引的短期 `StagedAttachment`。后续 `bindPrompt` 将已提交回执绑定到具体提示词轮次，未使用的回执由 `retirePrompt` 清理。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 实现 `FileUploads`（`ctx.fileUploads`）、流式上传与提示词绑定/回收 |
| [`src/http-route.ts`](src/http-route.ts) | 实现 `handleFileUploadHttp` 鉴权二进制流接收处理器 |
| [`src/protocol.ts`](src/protocol.ts) | 导出 `FILE_UPLOAD_PATH` 与相对路径 `FILE_UPLOAD_ROUTE` |
| [`src/types.ts`](src/types.ts) | 定义浏览器安全的 `FileUploadReceiptId`、`StagedAttachment` 与 `ClientFileUploadHooks` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`client/`](../README.zh.md) — 客户端包组概览。
- [`@game-agent/attachment`](../../attachment/attachment/README.zh.md) — 底层 `ctx.attachments` 存储接口。
- [`@game-agent/client-connection`](../connection/README.zh.md) — 承载 `/api/session/uploadFileBinary` 的 HTTP/RPC 网关。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响；用户发送提示词时，已绑定的 `PromptFileBinding` 附件会被解析进用户轮次消息，本包自身不注册系统提示词段或工具。

#### KV Cache 影响

暂存回执在组装轮次前解析为稳定的内容寻址附件条目，已提交历史消息不会因此发生前缀抖动。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

文件上传接收依赖外围附件与连接服务：

- 运行时必须同时挂载 `ctx.attachments`、`ctx.agents`、`ctx.commands` 与 `ctx.connection`。
- 尚未绑定或释放的暂存回执仅保存在宿主进程内存中，进程重启后不会保留未提交回执。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
