---
description: "用于压缩与智能体请求重试的持久化图片卸载插件：在触发 IMAGE_OFFLOAD_REQUIRED 时将最早保留的输入图片标记为已卸载，使后续请求改传占位文本。"
kind: "package-reference"
---

# `@game-agent/compaction-image-offload`

[English](README.md) | 中文

## 概述

`@game-agent/compaction-image-offload` 在模型请求因 `IMAGE_OFFLOAD_REQUIRED` 失败时，针对 `user/message` 与 `tool/result` 节点中最早保留的输入图片记录持久化 `image/offload` 决策。无论失败发生在 agent（智能体）请求（`agent/request-error`）还是压缩摘要（`compaction/summary-error`）阶段，该插件都会通过 `imageOffloadProjection` 将 `failure.offloadImages` 指定数量的图像标记为 `offloaded: true` 并直接触发重试，不消耗模型重试配额。独立的浏览器安全子路径 `./projection` 为宿主与客户端共享回放校验逻辑。已卸载标记在会话内永久生效，且跳过助手输出节点。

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

当模型路由支持图像输入且可能因图像数量或 token 限制抛出 `IMAGE_OFFLOAD_REQUIRED` 时，将 `compaction-image-offload` 与 `@game-agent/agent`、`@game-agent/session` 及 `@game-agent/compaction` 一同挂载。

<a id="when-to-choose-it"></a>
### 何时选用

当支持图像的模型路由实施单次请求图片数量或视觉 token 预算上限（`failure.offloadImages`）时选用本包。若浏览器端或离线回放消费方需投影 `image/offload` 会话事件而不加载 kernel（插件内核）宿主插件，应导入 `@game-agent/compaction-image-offload/projection`。

<a id="minimal-configuration"></a>
### 最小配置

在 `game-agent.patch.yml` 中直接挂载；[`src/index.ts`](src/index.ts) 不声明配置字段（`apply(ctx)` 直接注册监听器）：

```yaml
- id: image-offload
  name: '@game-agent/compaction-image-offload'
```

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何实现上述行为；可观测的外部约定见[使用本包](#use-this-package)。

<a id="design-concept"></a>
### 设计思路

在 `src/index.ts` 中，`apply(ctx)` 向 `ctx.sessions.registerMessageProjection` 注册 `imageOffloadProjection`，并挂载两个 waterfall（瀑布式事件）监听器：`agent/request-error`（扫描 `agent.session.surface.nodes`）与 `compaction/summary-error`（扫描失败摘要请求的 `sourceEventSeqs`）。两条路径均调用 `offloadOldestImages`，按请求顺序仅检查 `user/message` 与 `tool/result` 事件，按深度优先索引选取最多 `count` 个未卸载的 `image` 内容块，并追加一条 `image/offload` 事件。`src/projection.ts` 校验严格递增的 `imageIndexes`、拒绝重复或不在当前表面上的目标，并调用 `src/project-message.ts` 中的不可变 `offloadMessageImages`，全路径不引入 Node 内置模块。

<a id="source-map"></a>
### 源码导览

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口（`name`、`inject`、`apply`），注册消息投影与错误恢复监听器 |
| [`src/image-offload.ts`](src/image-offload.ts) | `offloadOldestImages`，按请求顺序扫描节点并追加 `image/offload` |
| [`src/projection.ts`](src/projection.ts) | 浏览器安全 `./projection` 入口，定义 `ImageOffloadTarget`、`image/offload` 与 `imageOffloadProjection` |
| [`src/project-message.ts`](src/project-message.ts) | 不可变函数 `offloadMessageImages`，为选中图像块设置 `offloaded: true` |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/compaction`](../compaction/README.zh.md) — 定义本插件所恢复的 `compaction/summary-error` waterfall。
- [`@game-agent/compaction-basic`](../compaction-basic/README.zh.md) — 在摘要命中图像限制时触发 `compaction/summary-error`。
- [`@game-agent/session`](../../core/session/README.zh.md) — 提供 `registerMessageProjection` 与消息投影回放宿主。
- [`@game-agent/llm`](../../llm/llm/README.zh.md) — 定义 `IMAGE_OFFLOAD_REQUIRED_CODE` 与已卸载图像占位文本渲染。

-----

<a id="model-experience"></a>
## 模型体验

<a id="model-experience-image-offload"></a>
### `@game-agent/compaction-image-offload`

#### 模型看到什么

对于 `image/offload` 选中的每处图像出现位置，`imageOffloadProjection` 会将 `user/message` 或 `tool/result` 内对应不可变 `image` 块的 `offloaded` 设为 `true`，使所有路由在后续请求中改为发送占位文本而非原始图像字节，同时保留文本内容与 `assistant/message` 块不变。

#### Token 影响

省略最早的 `failure.offloadImages` 个图像块可消减重试与后续请求的视觉 token 开销，仅保留简短占位文本 token，且不追加新的表面替代节点。

#### KV Cache 影响

将较早的 `user/message` 或 `tool/result` 中的图像标记为 `offloaded: true` 会原地改写 `session.surface` 较前位置的消息投影，使该次重试从最早被修改的消息起失效 KV Cache 前缀，随后在后续轮次重新保持稳定。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/image-offload.ts`](src/image-offload.ts) 与 [`src/projection.ts`](src/projection.ts) 源码核验的当前边界：

- `offloadOldestImages` 仅检查 `user/message` 与 `tool/result` 表面节点；`assistant/message` 或系统消息节点会被跳过，无法由本插件卸载。
- 当 `IMAGE_OFFLOAD_REQUIRED` 故障未携带 `failure.offloadImages`、取消信号已中止或已无未卸载输入图像时，监听器通过 `next()` 原样向下委托。
- `image/offload` 决策在会话日志中属于不可逆追加变更；已卸载的图像在后续轮次及切换模型后仍维持占位文本。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
