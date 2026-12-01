---
description: "重复安装安全的无损 JSON 校验与快照、deepFreeze、WeakMapWithValues、assertNever 与流式懒扫描 PartialArguments 视图。"
kind: "package-library"
---

# @game-agent/util-values

[English](README.md) | 中文

## 概述

`@game-agent/util-values` 提供全仓共享且重复安装安全的 JSON、不可变值与流式工具参数辅助原语。`snapshotJsonValue` 与 `isJsonValue` 跨执行域校验无损 JSON（拒绝 `-0`、循环引用、非有限数与非纯原型），`deepEqualJson` 执行结构化比较，`deepFreeze` 递归冻结对象图同时保留 `AbortSignal` 可变，`WeakMapWithValues` 将弱引用键与强保留可迭代 `Set` 配对，`assertNever` 保障联合分支穷尽检查。`PartialArguments` 对流式或已解析的 JSON 工具调用参数顶层字段按需懒扫描，避免重复扫描已回答字段。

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

当需要校验或拷贝无损 JSON 负载、深度冻结状态、维护弱键强值集合或增量读取流式工具调用参数时（由 `@game-agent/agent`、`@game-agent/agent-loop`、`@game-agent/session`、`@game-agent/session-format`、`@game-agent/llm`、`@game-agent/tools`、`@game-agent/sandbox` 与 `@game-agent/api-*` 消费），选用 `@game-agent/util-values`。本包为纯工具库，不提供 kernel（插件内核）插件接口。

### 入口点

直接从 `@game-agent/util-values` 导入值辅助函数或 `PartialArguments`。完整约定见 [`src/index.ts`](src/index.ts) 与 [`src/partial-json.ts`](src/partial-json.ts)。

```ts
import { PartialArguments, deepFreeze, snapshotJsonValue } from '@game-agent/util-values'

const snap = snapshotJsonValue({ count: 3, tags: ['a'] })
if (snap !== undefined) deepFreeze(snap)

const args = PartialArguments.fromText('{"command":"ls","timeoutMs":5000}')
const cmd = args.text('command') // 'ls'
```

若任一嵌套值无法无损往返 JSON，`snapshotJsonValue` 返回 `undefined`；`PartialArguments` 的所有读取方法均为全函数，字段缺失或类型不匹配时返回 `undefined` 或 `false` 而不抛错。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明迭代式 JSON 遍历、跨执行域原型检测与流式懒扫描状态机；公共约定见[使用本包](#use-this-package)。

### 设计概念

`walkJsonValue` 使用显式栈帧（`JsonWalkFrame[]`）替代递归，通过 `Function.prototype.toString` 核对跨执行域的原生 `Array.prototype` 与 `Object.prototype` 构造器，在支持多 realm 对象的同时拒绝子类、非可枚举或 symbol 属性、稀疏数组、循环引用与 `-0`。`deepFreeze` 同样采用迭代遍历并跳过 `AbortSignal` 实例，确保冻结后的配置仍可触发取消。`PartialArguments` 在追加文本块或已解析对象（`fromObject`）之上维护单遍顶层 JSON 对象扫描状态机（`Mode`），仅扫描至满足当前读取请求的位置，并缓存已回答结果（支持 `LengthReadOptions` 的 `step`/`offset` 粒度），以便界面在刷新时精准感知变化。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `JsonValue`、`assertNever`、`snapshotJsonValue`、`isJsonValue`、`deepEqualJson`、`deepFreeze`、`WeakMapWithValues` 与 `PartialArguments` 重导出 |
| [`src/partial-json.ts`](src/partial-json.ts) | 流式懒扫描 `PartialArguments` 状态机与 `LengthReadOptions` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/session-format`](../../session/session-format/README.zh.md) — 使用无损 JSON 值原语的持久化会话记录格式。
- [`@game-agent/agent-loop`](../../core/agent-loop/README.zh.md) — 消费 `PartialArguments` 与值原语的运行时。

-----

<a id="model-experience"></a>
## 模型体验

通过 `@game-agent/agent-loop` 与工具展示界面间接产生影响：`PartialArguments` 从流式 LLM（大语言模型）工具调用 JSON 参数中增量提取顶层字段供实时界面展示，不修改模型提示词或工具 schema。

#### KV Cache 影响

无。`@game-agent/util-values` 仅读取与校验 JSON 值，不构造系统提示词前缀或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于严格无损 JSON 规则与顶层流式扫描边界：

- **`PartialArguments` 仅流式解析顶层对象键**：嵌套对象路径在闭合前不会作为局部子对象流式拆解，闭合后按完整 `value` 读取。
- **严格无损 JSON 约束**：`snapshotJsonValue` 与 `isJsonValue` 拒绝 `-0`、`NaN`/`Infinity`、非纯类实例、稀疏数组、symbol 键与不可枚举属性。
- **`WeakMapWithValues` 需显式清理值引用**：每个关联的 `Value` 都会强保留于 `values` 集合中且只能归属单个键，调用方须显式调用 `delete()` 或 `clear()`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
