---
description: "监听 kernel loader 并自动将已挂载插件与显式配置包的 ./typert 宿主清单注册到 ctx.typert 的集成插件。"
kind: "package-reference"
---

# @game-agent/typert-loader

[English](README.md) | 中文

## 概述

`@game-agent/typert-loader` 连接 `@game-agent/kernel-loader` 与 `@game-agent/typert-registry`，在插件条目挂载时自动导入其 `./typert` 宿主产物，并将通过校验的 `TYPERT` 清单注册到 `ctx.typert`；条目卸载时同步清理注册。对于嵌套在其他插件内部、自身 fiber 没有独立 loader 条目的包，可通过 `Config.packages` 显式列出。启动期间显式包解析失败或清单畸形会聚合抛出 `AggregateError`，稳态运行期间的故障则按包隔离记录错误日志。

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

在所有通过 loader 加载插件、且希望自动向 `ctx.typert` 注册 `./typert` 产物的配置组合中挂载 `@game-agent/typert-loader`。

### 何时选用

凡是通过 `@game-agent/kernel-loader` 装配插件的部署（要求 `ctx.baseUrl` 已设置）均应选用本插件。若处于不含 `ctx.loader` 或 `ctx.baseUrl` 的精简测试上下文，应直接调用 `ctx.typert.register()` 手动注册。

### 最小配置

在 `game-agent.patch.yml` 中挂载，如有嵌套在其他插件内部的贡献包则通过 `packages` 补充列出：

```yaml
- id: typert-loader
  name: '@game-agent/typert-loader'
  config:
    packages: []
```

[`src/index.ts`](src/index.ts) 中 `Config`（`name = 'typert-loader'`、`inject = ['typert', 'loader']`）校验的字段如下：

| 字段 | 类型 | 默认值 | 约束与语义 |
|---|---|---|---|
| `packages` | `string[]` | `[]` | 非空精确 npm 包名列表，相对 `ctx.baseUrl` 解析且必须导出 `./typert` |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明 `@game-agent/typert-loader` 如何锚定包解析路径、校验 `TYPERT` 清单并增量协调插件生命周期；接入与配置见[使用本包](#use-this-package)。

### 设计思路

由于 pnpm 对依赖实施目录隔离，`apply` 要求 `ctx.baseUrl` 已赋值，并优先通过可选的 `ctx.get('pluginPackages')` 或 `createRequire(ctx.baseUrl)` 解析包清单。激活时，插件将显式 `packages` 与现有 `ctx.loader.entries()` 全部加入 `dirty` 集合，同时订阅 `internal/plugin` 事件，把后续挂载/卸载变化汇入微任务批次中按条目名增量刷新。`resolveArtifact` 检查 `exports['./typert']`（接受字符串或带 `default` 的条件对象，对无导出包或内建条目缓存为 `null`），按进程仅导入一次宿主面模块，并调用 `validateTypertManifest` 校验包属主归属、`face === 'host'`、schema 工厂、反射元数据与严格调用/编解码器字段，同时利用 `Object.getOwnPropertyDescriptors` 避免提前触发惰性 `jsonSchema` getter。启动阶段错误汇入 `AggregateError` 抛出；稳态微任务刷新错误经 `ctx.logger.error` 按包隔离记录。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `TYPERT_HOST_EXPORT`、`Config`、`validateTypertManifest` 与 `apply` 增量协调循环 |
| [`locale/en.json`](locale/en.json) | 英文插件元信息标题（`typert-loader`） |
| [`locale/zh.json`](locale/zh.json) | 中文插件元信息标题（`locale/` 下另有其他语言包） |
| [`tests/loader.spec.ts`](tests/loader.spec.ts) | 自动注册、卸载注销、嵌套 `packages` 与错误处理集成测试 |
| [`tests/lazy-info.spec.ts`](tests/lazy-info.spec.ts) | 验证清单校验不会提前触发惰性 `jsonSchema` getter |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [typert/ 包分组](../README.zh.md) — Typert 协议、生成器、注册表与加载器总览。
- [@game-agent/typert-registry](../registry/README.zh.md) — 本插件自动写入注册的 `ctx.typert` 服务实现。
- [@game-agent/kernel-loader](../../kernel/loader/README.zh.md) — 本插件监听的 loader 服务与 `internal/plugin` 生命周期事件。
- [@game-agent/typert-generator](../generator/README.zh.md) — 在构建期生成 `./typert` 宿主产物的静态生成器。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `@game-agent/typert-loader` 仅自动把已挂载插件包的 `./typert` 清单注册进 `ctx.typert`，不向模型暴露任何工具、提示词或消息。

#### KV Cache 影响

本包从不拦截或修改模型请求与工具 schema，对 KV Cache 没有任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

基于当前源码与测试验证的限制如下：

- 会在整个进程生命周期内永久缓存产物解析结论（`artifactPath`，含否定缓存 `null`）与已导入的 `TYPERT` 清单 Promise；包导出新增或变更 `./typert` 需重启进程才会生效。
- 强依赖 kernel 上下文设置 `ctx.baseUrl`；缺少配置树锚点时插件在激活阶段立即抛错。
- 运行中响应 `internal/plugin` 触发的微任务刷新若发生单包错误，仅通过 `ctx.logger.error` 记录而不向外抛出，而启动阶段错误会聚合抛出 `AggregateError`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
