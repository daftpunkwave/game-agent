---
description: "协调插件模块热替换与 profile 补丁配置重载的运行时服务（ctx.hmr），需配合 Node --expose-internals 运行。"
kind: "package-reference"
---

# @game-agent/hmr

[English](README.md) | 中文

## 概述

`@game-agent/hmr` 提供 `ctx.hmr` 服务，将工作区插件模块热替换（HMR）与精确路径的 profile 配置监听统一串行协调到微内核 Loader 上。它借助 `chokidar` 文件监听、磁盘模块状态跟踪（`ModuleFiles`）以及 Node 包清单缓存失效钩子（`PackageManifests`）平滑替换变更插件代次，并派发 `hmr/reload` 或 `hmr/change` 事件。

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

在开发态或需要不重启进程即刷新插件代码与 `game-agent.patch.yml` 的交互式守护进程 profile 中启用 `@game-agent/hmr`；在生产态单次 CLI 启动中可省略该插件，或配置 `root: []` 仅保留显式配置文件监听。

### 最小配置

`@game-agent/hmr` 在 [`src/index.ts`](src/index.ts) 中导出 `HmrConfig` 校验 schema：

```yaml
- id: hmr
  name: '@game-agent/hmr'
  config:
    root: []
    debounce: 100
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `base` | `undefined`（`.`） | 相对于 `ctx.baseUrl` 解析的基准监听目录 |
| `root` | `['.']` | 需要监听模块变更的根目录列表；设为 `[]` 可关闭目录扫描 |
| `ignored` | `['**/node_modules', '**/.*', 'cache', 'data']` | 排除在模块监听之外的 glob 模式列表 |
| `debounce` | `100` | 合并连续文件修改的防抖时间窗（毫秒） |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

挂载时 `Hmr` 要求 `ctx.loader.internal` 已启用（需传入 Node `--expose-internals` 参数），通过 `PackageManifests` 拦截底层 ESM/CJS 清单读取缓存，并利用 `ModuleFiles` 核对已加载模块文件的磁盘标识。`watchConfig` 专门监听模块目录之外的精确配置文件路径，`reconcileProfile` 在串行重载队列中统一完成配置条目对账，而 `handleError` 则借助 `@babel/code-frame` 格式化报错源码片段。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 提供 `Hmr` 服务（`ctx.hmr`）、`HmrConfig` 模式、`hmr/change`/`hmr/reload` 与 `reconcileProfile` |
| [`src/module-files.ts`](src/module-files.ts) | 实现 `ModuleFiles`，追踪已加载模块的磁盘文件身份 |
| [`src/package-manifest.ts`](src/package-manifest.ts) | 实现 `PackageManifests`，令变更目录的 `package.json` 缓存失效重读 |
| [`src/watch-config.ts`](src/watch-config.ts) | 实现 `watchConfig`，提供 profile 补丁文件精确路径监听 |
| [`src/error.ts`](src/error.ts) | 提供 `handleError`，附带源码片段格式化重载异常 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`boot/`](../README.zh.md) — 应用启动引导与重载服务包组概览。
- [`@game-agent/kernel-hmr`](../../kernel/hmr/README.zh.md) — 内核级模块热替换基础插件。
- [`@game-agent/config-editor`](../config-editor/README.zh.md) — 将 YAML 配置编辑与重载对账相结合。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/hmr` 仅管理插件模块热重载与文件系统监听，不向模型添加提示词或工具。

#### KV Cache 影响

本包不改写模型提示词前缀或对话历史，模块重载本身不会导致 KV Cache 失效。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

模块热重载能力依赖 Node 运行时内部钩子与单进程监听前提：

- 若启动器未开启 `ctx.loader.internal`（需 `--expose-internals`），构造 `Hmr` 会抛出 `--expose-internals is required for HMR service`。
- `PackageManifests` 钩住了 Node 内部 ESM/CJS 模块加载绑定，强依赖仓库支持的 Node.js 版本（`24.22.3+`）。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
