---
description: "Messages API 适配器基础库：提供请求序列化、SSE 流解析、Files API 图片上传与按凭据缓存的 /models 目录。"
kind: "package-library"
---

# @game-agent/llm-messages

[English](README.md) | 中文

## 概述

`@game-agent/llm-messages` 为 Anthropic Messages API 协议实现 `MessagesAdapter` 及共享宿主挂载逻辑（`registerMessagesProvider`）。作为供 [`@game-agent/llm-messages-api-key`](../llm-messages-api-key/README.zh.md) 等鉴权插件复用的基础库，它导出可组合配置 schema（`messagesConfigFields`、`catalogModelFields`）、SSE 流式解析器（`sse.ts`）、Files API 图片上传与配额回收（`MessagesFileStore`）、视觉 token 计价（`messagesImageTokens`）以及 `/models` 目录缓存（`ModelListingCache`）。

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

当编写负责绑定密钥并将 Messages 路由注册到 `ctx.llm` 的鉴权提供方插件（如 `@game-agent/llm-messages-api-key`）时，调用 `@game-agent/llm-messages`。业务 profile 应挂载具体认证插件，而非直接安装本库。

### 入口点

从 [`src/index.ts`](src/index.ts) 导入共享配置字段、选项解析器或提供方注册辅助函数：

```ts
import { messagesConfigFields, plainOptions, resolveAdapterOptions, registerMessagesProvider } from '@game-agent/llm-messages'

const options = () => resolveAdapterOptions(plainOptions(config), envSnapshot)
```

`MessagesAdapter` 将 `GenerateOptions` 转换为流式 SSE 分片并经 `providerError` 统一收敛故障，`MessagesFileStore` 则通过哈希索引复用已上传图片并在到期前自动刷新。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`serialize.ts` 将系统提示词快照、增量工具变化、文件与图片（`images.ts`、`request-files.ts`）映射为 Messages 协议子集（`wire-types.ts`），视觉 token 与超限卸载由 `image-tokens.ts` 及 `request-pricing.ts` 计算。`MessagesFileStore` 维护基于请求认证头分片（`auth-headers.ts`）的上传索引，并在遭遇配额上限时清理最旧的运行时上传对象；`ModelListingCache` 则负责凭据隔离的 `/models` 单飞拉取与版本兼容性过滤。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共导出入口：配置 schema、适配器、Files 存储、计价与模型列表 API |
| [`src/adapter.ts`](src/adapter.ts) | 实现 `LlmAdapter` 流式调用周期的 `MessagesAdapter` |
| [`src/config.ts`](src/config.ts) | 配置 schema、读取端点的 `messagesBaseURL` 和执行校验的 `resolveAdapterOptions` |
| [`src/serialize.ts`](src/serialize.ts) 与 [`src/translate.ts`](src/translate.ts) | 线协议序列化与严格保序的 SSE `StreamChunk` 转换 |
| [`src/files-api.ts`](src/files-api.ts) 与 [`src/file-store.ts`](src/file-store.ts) | Files API 客户端、复用索引与配额回收重试 |
| [`src/listing.ts`](src/listing.ts) 与 [`src/listing-cache.ts`](src/listing-cache.ts) | `GET /models` 解析、版本门控与单飞缓存 |
| [`src/image-tokens.ts`](src/image-tokens.ts) 与 [`src/request-pricing.ts`](src/request-pricing.ts) | 视觉像素/token 计价与图片卸载上限 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`llm/`](../README.zh.md) — LLM 适配器与鉴权包组概览。
- [`@game-agent/llm-messages-api-key`](../llm-messages-api-key/README.zh.md) — 包装本库的 API Key 鉴权插件。
- [`@game-agent/llm`](../llm/README.zh.md) — 厂商中立的 `LlmRuntime` 核心接口。

-----

<a id="model-experience"></a>
## 模型体验

### Messages 请求与工具封装（`serialize`、`MessagesAdapter`）

#### 模型看到什么

模型服务端接收系统块、对话轮次、工具定义与变更增量、思考开关参数（`thinking`、`reasoningEffort`），以及经 Files API 引用或内联 base64 编码且符合尺寸预算的图片块。

#### Token 影响

支持配置 `defaultContextWindow`（回退值 `1000000`）、默认 `maxTokens`（`256000`）、`maxRequestFilesBytes`（`128 MiB`）、`maxInlineRequestImageBytes`（`20 MiB`）与 `maxImagesPerRequest`（`600`），并通过 `messagesImageTokens` 精确计算视觉 token。

#### KV Cache 影响

凭借稳定的系统快照、仅追加/增量式工具变更策略（`in-history` / `addition-only`）以及基于内容哈希复用的 Files API 图片 ID，保证多轮对话前缀稳定命中 KV Cache。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

请求准备阶段强制执行协议与配额边界：

- 内置 `DEFAULT_MODELS` 为空（`models.ts`），部署时必须通过配置声明 `models` 或指向可用的 `/models` 接口。
- 单张上传图片严格不超过 `MAX_IMAGE_BYTES`（`32 MiB`），且 Files API 复用依赖上游服务支持。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
