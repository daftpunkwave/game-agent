---
description: 负责进程引导、profile 组合、分层 .env 加载、启动审计与配置模式导出的共享基础库。
kind: package-library
---

# @game-agent/app-boot

[English](README.md) | 中文

## 概述

`@game-agent/app-boot` 是驱动 CLI 与守护进程启动器的共享启动库。它负责解析 profile 目录与套件、按层级加载 `.env` 环境变量、组合基础与叠加的 `game-agent.patch.yml` 条目、审计必需的启动服务、安装显式失败（fail-loud）致命错误处理器，并内省提取活跃插件的 `Config` 模式。同时，它还会安装运行时包解析钩子（`PluginPackages`）并校验已安装插件的兼容性。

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

当构建需要标准 profile 组合、运行时模块解析覆写、启动期 fail-loud 诊断或 JSON 兼容配置模式导出的宿主入口（CLI 二进制、无头运行器或守护进程）时，应使用 `@game-agent/app-boot`。运行中的插件树内部组件通常注入 `ctx.profileContext` 或 `ctx.pluginPackages`，而不会再次调用 `boot()`。

### 入口点

从根包入口或 worker 引导子路径导入引导 API：

```ts
import {
  boot,
  PROFILE_TEMPLATES,
  initProfile,
  generateConfigSchema,
} from '@game-agent/app-boot'
```

### 公共 API

`@game-agent/app-boot` 扩展了 `Context`（`ctx.gameAgentHomePath`、`ctx.gameAgentPath`、`ctx.profileContext`、`ctx.pluginPackages`）并触发 `'app-boot/config-reload'` 事件，主要导出分为以下几类：

| 符号分组 | 代表性导出 | 源码 |
|---|---|---|
| 进程引导与守卫 | `boot`、`installFailLoud`（`FAIL_LOUD_RELEASE_TIMEOUT_MS = 2000`）、`mountRootInclude`、`auditStartupEntries`、`StartupError` | [index.ts](src/index.ts) |
| 分层环境与配置导出 | `resolveConfigPath`、`loadEnv`、`loadLayeredEnv`、`renderConfigDump`、`loadOptionalPatches`、`loadOverlayPatches` | [index.ts](src/index.ts) |
| Profile 生命周期 | `PROFILE_TEMPLATES`（`web`、`headless`、`host`、`sdk`、`sdk-minimal`）、`PROFILES_DIR`、`PROFILE_PATCH_FILENAME`、`initProfile`、`loadProfile`、`loadProfileDirectory`、`composeEntries`、`recomposeProfile`、`reconcileProfilePatches`、`sanitizeProfile` | [profile.ts](src/profile.ts) |
| 插件包解析与兼容性 | `PluginPackages`、`createRuntimeResolution`、`readProfilePlugins`、`reconcileProfilePlugins`、`writeProfileBundles`、`evaluatePluginCompatibility`、`readProfileCompatibility`、`setProfileVersionExemption`、`readPluginMeta`、`resolvePluginResource`、`assertBundlePlatform` | [service.ts](src/profile-resolution/service.ts) |
| 模式导出与上下文 | `generateConfigSchema`、`ProfileContext` | [config-schema/index.ts](src/config-schema/index.ts) |

-----

<a id="understand-the-implementation"></a>

## 理解实现

<details>
<summary>架构与源码映射</summary>

### 设计理念

`boot()` 会初始化分层环境变量文件，定位并解析 `$GAME_AGENT_HOME/profiles/<name>/game-agent.patch.yml` 下的 profile 树，通过 `createRuntimeResolution()` 挂接运行时包解析以保证用户安装的插件在各个 worker 中行为一致，随后结合可选补丁挂接内核 `include` 根树。启动审计会校验 `requiredStartupEntryIds`（`agent-loop`、`tool-executor-native`、`tool-executor-ptc`、`webserver`、`web-runtime`、`modules`、`connection`、`headless-runner`、`acp`、`sdk-jsonrpc-server`），在必需条目失败或缺失时抛出结构化的 `StartupError` 诊断信息。

### 源码映射

| 文件 | 职责 |
|---|---|
| [index.ts](src/index.ts) | 实现 `boot()`、`auditStartupEntries()`、`installFailLoud()`、环境/补丁加载器及主导出 |
| [profile.ts](src/profile.ts) | 管理 profile 初始化、补丁读取合并、条目组合与清理规范化 |
| [profile-context.ts](src/profile-context.ts) | 通过 `ctx.profileContext` 暴露当前活跃 profile 元数据与路径 |
| [profile-templates.ts](src/profile-templates.ts) | 定义 `web`、`headless`、`host`、`sdk` 与 `sdk-minimal` 五种 profile 启动模板 |
| [service.ts](src/profile-resolution/service.ts) | 实现 `PluginPackages`（`ctx.pluginPackages`）、运行时 bundle 解析与版本兼容性状态 |
| [config-schema/index.ts](src/config-schema/index.ts) | 借助 `@game-agent/schema` 生成统一的插件配置模式清单 |

</details>

-----

<a id="further-exploration"></a>

## 延伸阅读

- [`@game-agent/cmdline`](../cmdline/README.zh.md)：与 `boot()` 配合使用的命令行参数解析库。
- [`@game-agent/config-editor`](../config-editor/README.zh.md)：基于 `reconcileProfilePatches` 写入经校验的 profile 编辑。
- [`@game-agent/loader`](../../kernel/loader/README.zh.md)：由 `mountRootInclude` 挂载的底层内核配置加载器。
- [内核子系统](../../../docs/subsystems/kernel.zh.md)：了解 kernel 作用域、加载器与插件条目的组合方式。

-----

<a id="model-experience"></a>

## 模型体验

无：`@game-agent/app-boot` 仅在插件宿主启动前和外围解析 profile、依赖包与环境配置，不会修改 LLM 提示词或工具目录。

#### KV Cache 影响

Profile 引导仅在会话轮次开始前生成静态运行时配置，对 KV Cache 不造成任何直接失效压力。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

由于 `app-boot` 在进程启动阶段接管了 Node 模块解析与未捕获异常终止流程，部分操作具有宿主进程级限制。

- `generateConfigSchema()` 会在当前进程中直接导入工作区与插件模块并执行 `Config` getter 或工厂函数（要求目标代码可信），且不能与另一个活跃的运行时模块解析钩子并发执行。
- `installFailLoud()` 会绑定进程全局的 `uncaughtException` 与 `unhandledRejection` 处理器，专为独立守护进程或 CLI 设计，在致命退出前将清理超时限制在 `FAIL_LOUD_RELEASE_TIMEOUT_MS`（`2000` ms）。
- `PluginPackages.replace()` 若检测到包路径移动或安装映射变更，会抛出 `ResolutionRestartRequired`（`package-moved`），需要重启进程而不是在线热替换模块解析根。

<a id="dev-note"></a>

### 开发备注

<details>
<summary>开发者说明</summary>

无。

</details>
