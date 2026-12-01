---
description: 抽象 AttachmentStore 服务 seam、图像准入校验器与请求投影辅助工具。
kind: package-reference
---

# @game-agent/attachment

[English](README.md) | 中文

## 概述

`@game-agent/attachment` 定义了注册在 `ctx.attachments` 上的抽象 `AttachmentStore` 内核服务，将附件产生方和消费方与底层存储后端解耦。该包导出了严格的准入校验器（`admitEncodedImages`、`admitEncodedFile`、`admitPromptContent`）、图像缩放计算函数（`requestImageDimensions`、`longEdgeDimensions`）、品牌化 `AttachmentId` 与 `ImageVariantId` 类型以及强类型 `AttachmentError` 错误码。消费方只需依赖此能力 seam，具体存储则由运行时 profile 挂载。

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

### 安装与挂载

在需要注入或调用 `ctx.attachments` 的包中添加 `@game-agent/attachment` 依赖，并在活跃运行时 profile 中挂载诸如 [`@game-agent/attachment-local`](../attachment-local/README.zh.md) 的具体提供方。由于 `AttachmentStore` 是抽象基类，提供方应继承该类并注册到 `'attachments'` 服务键，而不能直接挂载本包。

```ts
import { AttachmentStore, AttachmentError } from '@game-agent/attachment'
import type { ImageMediaType, PromptAttachmentRef } from '@game-agent/attachment/types'
```

### 配置

`@game-agent/attachment` 本身不定义插件 `Config` 模式；单图字节上限、像素上限与消息图片数量上限等运行时限制均由活跃提供方通过 `imageLimits()` 返回。

### 公共 API

`ctx.attachments` 暴露 `AttachmentStore`（`Service` 键 `'attachments'`）以及独立的准入校验与尺寸计算工具：

| 符号 | 职责 | 源码 |
|---|---|---|
| `AttachmentStore` | 抽象服务基类，提供 `imageLimits()`、`validateImage()`、`saveImages()`、`admitPromptContent()` 以及抽象方法 `saveImage()` / `readImage()` | [index.ts](src/index.ts) |
| `AttachmentError`、`isAttachmentError`、`isImageAdmissionError` | 覆盖准入校验、查找、I/O、请求投影与不支持文件操作的强类型错误类与守卫 | [error.ts](src/error.ts) |
| `admitEncodedImages`、`admitEncodedFile`、`decodeBase64Strict` | 纯函数准入校验器，执行严格 base64 解码、容器头嗅探以及尺寸、像素和字节预算检查 | [admission.ts](src/admission.ts) |
| `requestImageDimensions`、`longEdgeDimensions` | 面向 LLM 请求投影的等比像素与长边缩放纯数学计算函数 | [request-projection.ts](src/request-projection.ts) |
| `@game-agent/attachment/types` | 定义 `ImageMediaType`（`image/png`、`image/jpeg`、`image/webp`、`image/gif`）、`AttachmentId`、`ImageVariantId` 及存储 DTO | [types.ts](src/types.ts) |

-----

<a id="understand-the-implementation"></a>

## 理解实现

<details>
<summary>架构与源码映射</summary>

### 设计理念

该包仅作为内核服务 seam 存在，使会话指令、HTTP 上传桥接与 LLM 请求构建器无需硬编码本地磁盘路径或图像处理库。`AttachmentStore` 在发起任何写入前先通过 `admitEncodedImages` 对整批输入做严格预校验，确保校验失败时不触发任何写操作。对于原样文件流读写（`saveFile`、`saveFileStream`、`readFileStream`）和降采样请求投影（`readImageRequest`）等可选能力，默认实现采用 fail-closed 策略，除非提供方覆写，否则抛出 `ATTACHMENT_FILES_UNSUPPORTED` 或 `ATTACHMENT_PROJECTION_UNSUPPORTED`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [index.ts](src/index.ts) | 声明 `AttachmentStore`、扩展 `Context`（`ctx.attachments`）并重导出辅助函数 |
| [types.ts](src/types.ts) | 定义品牌化 ID、受支持的 `ImageMediaType` 字面量、限制配置与文件存储记录 |
| [error.ts](src/error.ts) | 定义 `AttachmentErrorCode`、`AttachmentError` 及错误分类判断函数 |
| [admission.ts](src/admission.ts) | 实现严格 base64 解码、容器格式嗅探、像素/尺寸校验与批量限额准入 |
| [request-projection.ts](src/request-projection.ts) | 计算受 `maxPixels` 与 `maxLongEdge` 约束且不放大的目标图像尺寸 |

</details>

-----

<a id="further-exploration"></a>

## 延伸阅读

- [`@game-agent/attachment-local`](../attachment-local/README.zh.md)：实现 `AttachmentStore` 的本地文件系统提供方。
- [`@game-agent/llm`](../../llm/llm/README.zh.md)：消费 `readImageRequest` 与附件引用的 LLM 请求构建器。
- [会话子系统](../../../docs/subsystems/session.zh.md)：了解会话轮次如何准入并引用附件。

-----

<a id="model-experience"></a>

## 模型体验

间接产生影响：通过 `@game-agent/llm` 以及指令、工具等消费方将图片附件解析为提交给模型的提示词内容或在准入失败时提前报错；本包自身不直接注册任何系统提示词段或工具。

#### KV Cache 影响

本包不引入系统提示词、工具模式或轮次内标记，因此自身对 KV Cache 不会产生失效压力。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

作为抽象服务 seam，`@game-agent/attachment` 刻意将字节持久化、并发控制与生命周期保留策略委托给具体提供方。

- 本身不直接存储或读取附件字节；运行时必须挂载诸如 `@game-agent/attachment-local` 的具体提供方才能获得 `ctx.attachments`。
- `saveImages()` 和 `admitPromptContent()` 会在写入前完成全部校验，但如果某个对象发布后后续写入发生存储故障，已发布的内容寻址对象不会自动回滚或垃圾回收。
- 除非具体提供方覆写，否则默认的 `saveFile()`、`saveFileStream()`、`readFileStream()` 与 `readImageRequest()` 会抛出 `ATTACHMENT_FILES_UNSUPPORTED` 或 `ATTACHMENT_PROJECTION_UNSUPPORTED`，`imageHostPath()` 与 `fileHostPath()` 默认返回 `undefined`。

<a id="dev-note"></a>

### 开发备注

<details>
<summary>开发者说明</summary>

无。

</details>
