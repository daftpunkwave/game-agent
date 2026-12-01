---
description: "零依赖微内核基础工具库（@game-agent/kit）：提供 compareCodeUnits 排序、数组集合、深拷贝与深度相等、二进制转换、Time 格式化与 Volatile 引用。"
kind: "package-library"
---

# @game-agent/kit

[English](README.md) | 中文

## 概述

`@game-agent/kit` 是零外部依赖的 TypeScript 基础工具库，服务于 `@game-agent/kernel`、`@game-agent/schema` 及下游各工作区包。它提供确定性的 UTF-16 码元字符串排序（`compareCodeUnits`）、数组集合运算、字符串命名转换、二进制/十六进制/Base64 转换、`clone()`/`deepEqual()`、`Time` 常量与模板格式化，以及 `Volatile` 共享配置引用。需要在微内核层安全引入基础辅助函数而不引入第三方依赖时，直接导入 `@game-agent/kit`。本包仅导出纯函数与类型，不含插件入口。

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

在微内核及各能力包中需要确定性排序（`compareCodeUnits`）、深层结构判等（`deepEqual`）、易变配置热更新或时间/字符串辅助函数时使用 `@game-agent/kit`。本仓库禁止在需要确定性排序处使用 `localeCompare`，统一选用 `compareCodeUnits`。

### 入口点

直接从 `@game-agent/kit` 导入所需辅助函数。完整导出模块见 [`src/index.ts`](src/index.ts)。

```ts
import { compareCodeUnits, deepEqual, createVolatile } from '@game-agent/kit'

const sorted = ['b', 'a'].sort(compareCodeUnits)
const same = deepEqual({ x: 1 }, { x: 1 })
const ref = createVolatile({ limit: 10 })
```

所有函数均为同步纯函数或轻量容器；当触发参数校验时抛出标准 JavaScript `TypeError` 或 `RangeError`（例如向 `compareCodeUnits` 传入非字符串）。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节概述 `@game-agent/kit` 重导出的各工具模块；外部用法见[使用本包](#use-this-package)。

### 设计概念

`@game-agent/kit` 在 `src/index.ts` 下汇聚了七个职责单一的模块，且无任何外部运行时或对等依赖（peer dependency），因此可被 `packages/` 下任意层级安全引用。`order.ts` 定义全仓统一的 UTF-16 码元比较器（`a < b ? -1 : a > b ? 1 : 0`）。`volatile.ts` 借助私有写入符号 `Symbol.for('kit.volatile.write')` 将可变配置子树封装为递归只读快照（`Volatile<T>`），使 `@game-agent/kernel-loader` 无需重启插件 fiber 即可就地提交易变配置更新。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共入口，重导出全部七个工具模块 |
| [`src/order.ts`](src/order.ts) | `compareCodeUnits()` 统一 UTF-16 字符串比较器 |
| [`src/array.ts`](src/array.ts) | `contain`、`intersection`、`difference`、`union`、`deduplicate`、`remove`、`makeArray` |
| [`src/misc.ts`](src/misc.ts) | `Dict`、`Awaitable`、`isNullable`、`isPlainObject`、`pick`、`omit`、`mapValues`、`defineProperty` |
| [`src/string.ts`](src/string.ts) | `capitalize`、`camelCase`、`paramCase`、`snakeCase`、`hyphenate`、`trimSlash`、`sanitize` |
| [`src/time.ts`](src/time.ts) | `Time` 毫秒常量、`Time.template()` 与时长格式化 |
| [`src/types.ts`](src/types.ts) | `is`、`clone`、`deepEqual` 及十六进制/Base64 `ArrayBuffer` 转换 |
| [`src/volatile.ts`](src/volatile.ts) | `Volatile`、`createVolatile`、`isVolatile`、`volatileEntries` 与 `updateVolatile` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/kernel/`](../README.zh.md) — 微内核分组总览。
- [`@game-agent/kernel`](../kernel/README.zh.md) — `kit` 类型与对象工具的主要消费方。
- [`@game-agent/schema`](../schema/README.zh.md) — 与 `kit` 易变引用及 `deepEqual` 协同工作。
- [`@game-agent/kernel-loader`](../loader/README.zh.md) — 借助 `volatileEntries` 与 `updateVolatile` 实现无重启配置热更新。

-----

<a id="model-experience"></a>
## 模型体验

通过下游调用方间接产生影响：`@game-agent/kit` 本身不包含提示词或工具接口，而 `@game-agent/decision`、`@game-agent/gateway` 与 `@game-agent/tools` 均依赖 `compareCodeUnits` 保持提示词与动作目录排序的确定性。

#### KV Cache 影响

无直接影响；下游包利用 `compareCodeUnits` 消除因本地语言排序规则差异引起的工具列表与系统提示词抖动。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制反映了 `@game-agent/kit` 刻意收敛的职责范围：

- **仅按 UTF-16 码元序排序**：`compareCodeUnits` 有意忽略本地化排序规则以保证跨环境确定性，因此不适用于面向人类界面展示的本地化排序。
- **不包含 Node 专属 I/O 或进程辅助函数**：文件系统、代理与进程工具均位于 `packages/util/*`，不在 `@game-agent/kit` 内。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
