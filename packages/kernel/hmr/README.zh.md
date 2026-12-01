---
description: "开发态模块热替换插件（@game-agent/kernel-hmr）：监听插件代码与配置文件变更，执行局部重载或全量退出并在失败时自动回滚。"
kind: "package-reference"
---

# @game-agent/kernel-hmr

[English](README.md) | 中文

## 概述

`@game-agent/kernel-hmr` 基于 `@game-agent/kernel-loader` 与 `@game-agent/kernel-timer` 提供 `ctx.hmr`（`Hmr`）开发态热模块替换服务。它通过 `chokidar` 监听配置目录，将变更文件划分为框架外部依赖（触发 `loader.exit()`）、已加载的 ESM/CJS 插件（防抖后局部重载并在出错时回滚）以及 `@game-agent/kernel-include` 配置文件（调用 `include.refresh()`）。在 Node.js 本地快速迭代插件时选用本包。该服务严格要求启动 Node.js 时传入 `--expose-internals`，以便 `ctx.loader.internal` 读写 ESM 模块加载缓存。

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

在开发态 profile 中随 `@game-agent/kernel-loader` 与 `@game-agent/kernel-timer` 一同挂载 `@game-agent/kernel-hmr`，并使用 `--expose-internals` 启动 Node.js。

### 适用场景

当本地开发插件或配置文件需要修改保存后自动重载受影响的插件 fiber 或配置树、无需手动重启进程时，选用 `@game-agent/kernel-hmr`。未启用 `--expose-internals` 或禁止动态文件监听的生产环境请勿挂载。

### 最小配置

在 Kernel YAML 中挂载 `@game-agent/kernel-hmr`，可按需调整监听目录、忽略规则与防抖延迟：

```yaml
- id: hmr
  name: '@game-agent/kernel-hmr'
  config:
    root:
      - '.'
    ignored:
      - '**/node_modules'
      - '**/.*'
      - 'cache'
      - 'data'
    debounce: 100
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `base` | `string` | `undefined` | 相对于 `ctx.baseUrl` 的监听基准目录（同时透传 `ChokidarOptions`） |
| `root` | `string[]` | `['.']` | 传给 `chokidar.watch()` 的监听根目录列表 |
| `ignored` | `string[]` | `['**/node_modules', '**/.*', 'cache', 'data']` | 通过 `picomatch` 过滤忽略的 glob 模式列表 |
| `debounce` | `number` | `100` | 触发 `partialReload()` 前的防抖毫秒数 |

`Hmr.Config` 与 `hmr/*` 事件见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明依赖图遍历、局部重载与回滚机制；配置方法见[使用本包](#use-this-package)。

### 设计概念

启动时，`Hmr` 遍历 `process.argv[1]` 的 `ModuleJob` 依赖树（`loadDependencies()`）收集框架自身外部依赖 `externals`，一旦这些文件变更便调用 `loader.exit()` 触发整进程退出重启。当 `chokidar` 捕获 `watchBaseDir` 下的文件变更时，位于 `loader.internal.loadCache` 中的模块会先进入暂存队列，等待 `config.debounce` 毫秒后执行 `partialReload()`。`partialReload()` 沿依赖链向上定位已加载的 `Plugin` 条目（`ctx.registry`），清理受影响的 `ModuleLoader` 缓存项、重新导入模块并更新活跃条目，同时派发 `hmr/reload`（未追踪文件则派发 `hmr/change`）。若重载失败，`handleError()` 使用 `@babel/code-frame` 打印源码高亮错误，并回滚模块缓存、重新注册旧版插件运行时。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `Hmr` 服务（`ctx.hmr`）、`Hmr.Config`、`chokidar` 监听、局部重载与失败回滚 |
| [`src/error.ts`](src/error.ts) | 基于 `@babel/code-frame` 格式化 esbuild 与运行时异常的 `handleError()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/kernel/`](../README.zh.md) — 微内核分组总览。
- [`@game-agent/kernel-loader`](../loader/README.zh.md) — 提供 `ctx.loader.internal`（`ModuleLoader`）与 `loader.exit()`。
- [`@game-agent/kernel-include`](../include/README.zh.md) — 配置文件变更时自动触发 `include.refresh()`。
- [`@game-agent/kernel-timer`](../timer/README.zh.md) — 提供合并高频文件变更事件的 `ctx.debounce()`。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/kernel-hmr` 仅用于开发期文件监听与插件热重载，不提供模型提示词或工具接口。

#### KV Cache 影响

无直接影响；会话中途热重载产生提示词或工具定义的插件会在下一轮次改变组装后的上下文。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了 Node.js ESM 加载器内部机制与开发态定位：

- **必须启用 Node.js `--expose-internals`**：若 `ctx.loader.internal` 不可用，构造 `Hmr` 会直接抛出 `'--expose-internals is required for HMR service'`。
- **修改框架外部依赖会触发全量退出**：修改 `process.argv[1]` 初始依赖树中的任意文件会调用 `loader.exit()`，而非局部热替换。
- **强依赖 `loader` 与 `timer` 服务**：`Hmr` 通过 `@Inject('loader')` 与 `@Inject('timer')` 声明依赖，缺少任一服务均无法启动。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
