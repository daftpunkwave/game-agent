---
description: "为会话配置 Anthropic Messages、OpenAI Chat Completions 与 OpenAI Responses 提供商。"
kind: "package-reference"
---

# @game-agent/llm-compatible-providers

[English](README.md) | 中文

## 概述

本插件注册使用 Anthropic Messages、OpenAI Chat Completions 和 OpenAI Responses 的自定义模型路由。可以在 Web 设置或宿主配置中填写端点及模型 ID。请求时从凭据存储查找密钥，省略密钥引用时可使用允许匿名访问的端点。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

<a id="use-this-package"></a>
## 使用本包

在 Web 配置中打开 **设置 → 模型 → 添加模型提供商**。选择协议并填写 API 根地址及模型 ID。OpenAI 兼容路由通常使用 `https://gateway.example/v1` 这样的地址。Messages 路由支持直接使用服务源地址或以 `/v1` 结尾的端点。

```yaml
- id: llm-compatible-providers
  name: '@game-agent/llm-compatible-providers'
  config:
    providers:
      relay:
        api: openai-responses
        baseURL: https://gateway.example/v1
        apiKeyEnv: GAME_AGENT_PROVIDER_RELAY_API_KEY
        models:
          - id: model-id
```

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节</summary>

[插件](src/index.ts)通过 `ctx.llm` 发布可用路由和配置目录。发现模型时，已存凭据与所选端点和协议绑定。Messages 沿用现有传输。[OpenAI 请求](src/openai-request.ts)按各自协议投影会话历史，[流式解析](src/openai-stream.ts)保留工具调用关联和 token 用量。

</details>

<a id="further-exploration"></a>
## 延伸阅读

- [模型设置](../../client/ui-settings-models/README.zh.md) — 提供商创建、凭据编辑及模型发现。
- [LLM 运行时](../llm/README.zh.md) — 通用流式响应、模型目录及工具调度契约。
- [Messages 传输](../llm-messages/README.zh.md) — 共享的 Anthropic Messages 及事件流解析。

<a id="model-experience"></a>
## 模型体验

通过会话选用的模型路由及其消息、函数调用格式间接影响模型。

#### KV Cache 影响

请求保持消息顺序，并在提供商公布数据时单独记录缓存命中数。Responses 请求提交本地会话历史，可向同一端点和模型重放加密推理项。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

实际支持的模型 ID 及功能由端点决定。

- 自动发现依赖端点提供 `GET /models`，也可在表单中手动维护模型列表。
- Chat 适配器使用 `max_completion_tokens` 和流式用量，Responses 使用 `max_output_tokens` 和 `store: false`。
- OpenAI 图像输入以行内数据传给声明支持图像的模型。工具结果使用文本格式。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护工作上下文</summary>

无。

</details>
