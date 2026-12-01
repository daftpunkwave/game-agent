---
description: 基于本地磁盘的内容寻址 AttachmentStore 实现，支持延迟 sharp 图像标准化与请求缓存。
kind: package-reference
---

# @game-agent/attachment-local

[English](README.md) | 中文

## 概述

`@game-agent/attachment-local` 在本地文件系统上实现了 [`@game-agent/attachment`](../attachment/README.zh.md)（`ctx.attachments`）。它负责校验入站图像，在 `<gameAgentHome>/attachments/v1` 下以内容寻址方式原子持久化 PNG、JPEG 与 WebP 对象，通过延迟加载的 `sharp` 对超限栅格图像进行标准化，并在附件缓存目录中去重缓存 LLM 请求变体。同时，它也支持已上传文件的宿主侧原样存储与流式读写。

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

在运行时 profile 补丁中挂载 `LocalAttachmentStore`（如基础包组配置 [game-agent.patch.yml](../../bundle/base/game-agent.patch.yml) 所示）：

```yaml
- id: attachment-local
  name: '@game-agent/attachment-local'
  config: {}
```

### 配置

`LocalAttachmentStore.Config` 控制存储根目录、准入上限、标准化阈值、压缩并发度以及请求投影余量：

| 选项 | 类型 | 默认值 | 用途 |
|---|---|---|---|
| `gameAgentHome` | `string` | `$GAME_AGENT_HOME` 或 `~/.game-agent` | 持久化 `attachments/v1` 对象与请求图像缓存的根目录 |
| `maxImageBytes` | `number` | `52428800`（50 MiB） | 单张入站图像允许的最大编码字节数 |
| `maxImagesPerMessage` | `number` | `20` | 单条提示词批次允许准入的最大图片数量 |
| `maxMessageImageBytes` | `number` | `209715200`（200 MiB） | 单批图片的总解码字节预算 |
| `maxImagePixels` | `number` | `64000000` | 单张入站图像的最大像素数（`width * height`） |
| `maxImageDimension` | `number` | `65535` | 单张入站图像宽或高的最大像素边长 |
| `normalizedImageMaxPixels` | `number` | `4194304`（`2048 * 2048`） | 超过该像素阈值时由 `sharp` 降采样存储图像 |
| `normalizedImageMaxDimension` | `number` | `8192` | 超过该单边尺寸阈值时由 `sharp` 降采样存储图像 |
| `normalizedImageMaxBytes` | `number` | `4194304`（4 MiB） | 超过该字节数时触发有损 WebP/JPEG 重压缩 |
| `imageCompressionConcurrency` | `number` | `2`（`1..8`） | 并发 `sharp` 压缩任务的 FIFO 信号量上限 |
| `requestImageMinShrinkFactor` | `number` | `1.1`（`> 1`） | 生成并缓存降采样请求图像变体所需的最小缩放比例 |
| `requestImageByteHeadroom` | `number` | `0.95`（`0 < x <= 1`） | 编码请求图像变体时占 `maxBytes` 的目标预算比例 |

### 公共 API

`LocalAttachmentStore` 在 `ctx.attachments` 上完整实现了 [`AttachmentStore`](../attachment/README.zh.md) 服务接口，补充了本地磁盘持久化、宿主路径解析（`imageHostPath`、`fileHostPath`）、原样文件流读写（`saveFile`、`saveFileStream`、`readFileStream`）以及有界缓存请求投影（`readImageRequest`）。

-----

<a id="understand-the-implementation"></a>

## 理解实现

<details>
<summary>架构与源码映射</summary>

### 设计理念

入站图像在落盘前会先经过严格的魔数容器校验；已满足体量要求且合法的图像会直接走快速路径，无需经由 `sharp` 解码即可保存为基于 SHA-256 的内容寻址对象。超限图像进入有界的 `CompressionLimiter` 队列，按 EXIF 自动旋正、标准化为 8-bit sRGB，并沿 `[85, 75, 60]` 质量阶梯编码（含透明通道选 WebP，不透明选 JPEG）。目录采用 `0700` 权限，已发布对象文件设为 `0400` 只读；`readImageRequest` 通过 `SharedRequest` 在内存中和缓存目录中对相同的 `request-image-v7` 变换执行去重。

### 源码映射

| 文件 | 职责 |
|---|---|
| [index.ts](src/index.ts) | 定义 `LocalAttachmentStore`、校验 `Config` 并实现 `AttachmentStore` 全部方法 |
| [normalization.ts](src/normalization.ts) | 根据配置阈值判定直接存储还是交由 `sharp` 降采样和重压缩 |
| [store.ts](src/store.ts) | 管理 `attachments/v1/{objects,tmp}` 目录布局、SHA-256 对象命名、原子晋升与路径读取 |
| [file-store.ts](src/file-store.ts) | 处理基于内容寻址的原样文件存储、流式写入及 Windows 兼容的安全文件名清洗 |
| [request-image.ts](src/request-image.ts) | 实现请求图像缓存变体解析（`request-image-v7`）与 `SharedRequest` 并发去重 |
| [image.ts](src/image.ts) | 通过 `@game-agent/lazy-require` 延迟加载原生 `sharp` 并提取标准化元数据 |
| [encoding.ts](src/encoding.ts) | 沿 `[85, 75, 60]` 质量档位编码满足像素与字节预算的 WebP/JPEG 变体 |
| [compression-limiter.ts](src/compression-limiter.ts) | 提供受 `imageCompressionConcurrency` 约束的 FIFO 异步并发门控 |

</details>

-----

<a id="further-exploration"></a>

## 延伸阅读

- [`@game-agent/attachment`](../attachment/README.zh.md)：抽象 `AttachmentStore` seam 与共享准入校验器。
- [`@game-agent/file-upload`](../../client/file-upload/README.zh.md)：将 HTTP multipart 上传文件写入该存储的桥接包。
- [`@game-agent/bundle-base`](../../bundle/base/README.zh.md)：默认装配 `attachment-local` 的运行时 profile  bundle。

-----

<a id="model-experience"></a>

## 模型体验

间接产生影响：通过将存储图像标准化在像素与字节上限之内，并提供受字节预算约束的 `readImageRequest` 变体，使多模态提示词保持在模型提供方限制以内，避免跨轮次重复编码。

#### KV Cache 影响

基于内容寻址的 `AttachmentId` 与确定性的 `request-image-v7` 变体保证历史轮次中的图片字节稳定不变，从而在上下文复用历史附件时不会引发不必要的视觉 token 抖动。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

`@game-agent/attachment-local` 优先保证抗损坏能力与零配置本地持久化，而未内置自动生命周期清理。

- 首次触发标准化或 `readImageRequest` 图像变换时要求原生 `sharp` 二进制插件可正常加载；若入站图片已符合规格走快速路径，则不会触发 `sharp` 加载。
- 内容寻址对象、原样文件及请求图像缓存变体目前没有内置垃圾回收或磁盘保留上限，过期二进制对象会留在磁盘上直至外部清理。
- 超出标准化阈值的动态 GIF 在标准化阶段会被展平为单帧 8-bit sRGB 静态图像。
- 原样文件接口（`saveFile`、`saveFileStream`）在本存储实现中不限制单个文件字节长度（由调用方或上传接口控制大小上限）。

<a id="dev-note"></a>

### 开发备注

<details>
<summary>开发者说明</summary>

无。

</details>
