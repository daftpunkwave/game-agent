---
description: "监听 tools/execute 并向 exec.signal 注入按工具声明的 timeoutMs 截止时间、超时后返回 TOOL_TIMEOUT 的协作式守卫插件。"
kind: "package-reference"
---

# @game-agent/tool-call-timeout-policy

[English](README.md) | 中文

## 概述

`@game-agent/tool-call-timeout-policy` 为声明了 `timeoutMs` 预算的工具提供协作式超时控制，而不通过竞争竞态提前丢弃未结算的 Promise。启用后，它拦截 `tools/execute`，将 `@game-agent/timeout` 派生的截止信号注入 `exec.signal`，在返回后立即恢复上游信号以免干扰 `tools/post-execute`，并仅在自身计时器触发时将结果替换为结构化 `TOOL_TIMEOUT` 错误。未声明 `timeoutMs` 的工具保持原样透传，由调用方主动取消的调用仍保留 `TOOL_ABORTED`。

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

当部署中存在声明了 `timeoutMs` 且遵守 `exec.signal` 取消约定的工具时，应挂载 `@game-agent/tool-call-timeout-policy`。

### 何时选用

当你需要在一个 `tools/execute` 监听器中统一处理所有带预算工具的 `TOOL_TIMEOUT` 错误归因、避免在每个工具内重复编写定时器时，选用本包。若工具本身忽略 `exec.signal` 且无法在中止后自行结束，不要期望本包将其强行杀死，因为该包装器会等待工具达到完全停稳（quiescence）。

### 最小配置

本插件导出 `name = 'timeout-policy'` 与 `inject = ['tools']`，无须任何 `Config` 配置项（`apply(ctx)`）：

```yaml
- id: timeout-policy
  name: '@game-agent/tool-call-timeout-policy'
```

完整导出（[`TOOL_TIMEOUT`](src/index.ts#L25)、`name`、`inject` 与 `apply`）定义于 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明包装器如何在 `tools/execute` 中区分超时归因并安全恢复信号；对外接入方式与导出约定见[使用本包](#use-this-package)。

### 设计思路

在 `ctx.on('tools/execute', ...)` 回调中，`apply` 通过 `ctx.tools.get(exec.name, exec.agent)?.timeoutMs` 读取预算。若未配置预算，则直接调用 `next()` 且不修改 `exec.signal`。若存在 `timeoutMs`，则调用 `@game-agent/timeout` 的 `deadline(exec.signal, timeoutMs, TOOL_TIMEOUT)` 创建作用域资源 `using d`，暂时将 `exec.signal` 替换为 `d.signal`，并在 `finally` 块中恢复原始信号，防止下游 `tools/post-execute` 监听器误读本插件的已中止信号。待 `await next()` 返回后，通过 `timeoutOf(d.signal, TOOL_TIMEOUT) !== undefined` 精确判断是否为本层定时器触发；作用域码隔离可避免把外层包装器超时或上游取消误判为本层超时。确认超时后，包装器返回 `{ content: [{ type: 'text', text: 'Error: tool call timed out after <timeoutMs>ms' }], isError: true, error: { message, info: { name: 'ToolTimeoutError', code: TOOL_TIMEOUT } } }`。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `TOOL_TIMEOUT` 常量、`inject: ['tools']` 与协作式 `apply` 包装器 |
| [`locale/en.json`](locale/en.json) | 英文插件元信息标题（`tool-call-timeout-policy`） |
| [`locale/zh.json`](locale/zh.json) | 中文插件元信息标题 |
| [`tests/timeout-policy.spec.ts`](tests/timeout-policy.spec.ts) | 伪造时钟超时替换、上游取消归因、HMR 卸载及 Loader 解包验证测试 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [guard/ 包分组](../README.zh.md) — 工具调用守卫包家族总览。
- [@game-agent/timeout](../../util/timeout/README.zh.md) — 用于实现作用域隔离计时的 `deadline` 与 `timeoutOf` 原语。
- [@game-agent/tools](../../core/tools/README.zh.md) — `ToolDefinition.timeoutMs`、`TOOL_ABORTED` 与 `tools/execute` 瀑布式约定。
- [@game-agent/repeat-tool-reminder](../repeat-tool-reminder/README.zh.md) — 同组用于检测连续重复调用的提醒守卫插件。

-----

<a id="model-experience"></a>
## 模型体验

### `tools/execute` 超时结果替换

#### 模型看到什么

当工具在预算内返回或未声明 `timeoutMs` 时，模型看到工具自身的 `ToolExecutionResult`。一旦该工具的 `timeoutMs` 到期，包装器会将工具的中止输出统一替换为 `Error: tool call timed out after <timeoutMs>ms`（`isError: true`，`error.info: { name: 'ToolTimeoutError', code: 'TOOL_TIMEOUT' }`）。

#### Token 影响

工具正常返回或未设预算时增加 0 个 token；超时触发时将可能冗长的提供方中止输出收敛为固定的单行错误信息（约 12 个 token）。

#### KV Cache 影响

包装逻辑仅环绕单次工具执行过程，不修改工具 schema、系统提示词或历史消息，因此不影响跨轮次的 KV Cache 前缀命中。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

基于当前源码与测试验证的限制如下：

- 仅提供协作式超时：若工具实现忽略 `exec.signal` 且永不 settle，`await next()` 将一直挂起，因为包装器刻意不使用会留下孤儿任务的 `Promise.race`。
- 不支持插件级默认超时时间或全局覆写 `Config`；`ToolDefinition` 未设置 `timeoutMs` 的工具不受本插件限制。
- [`src/index.ts`](src/index.ts) 保留了未决的包名一致性备注：npm 包名为 `@game-agent/tool-call-timeout-policy`，而目录与插件 `name` 为 `timeout-policy`（拟在首次打 tag 发布前决定是否统一更名为 `@game-agent/timeout-guard`）。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
