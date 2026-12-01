---
description: "util 包分组：位于 packages/util/ 下的 22 个基础工具库，涵盖原子写入、显式端口、时间、错误基类、HTTP 代理、原生命令、输出保留、文本检索与值辅助工具。"
kind: "package-group"
---

# `util/` — 运行时与宿主共享基础工具

[English](README.md) | 中文

## 概述

`util` 包分组提供 22 个基础库，服务于 **game-agent** 的运行时、协议层、认知层、宿主与客户端包。每个包仅导出纯 TypeScript 函数、类或类型声明，不暴露 kernel（插件内核）插件接口。在 `pnpm check:boundaries` 边界门禁下，`util` 包仅允许依赖同组或 `kernel` 包，从而将错误基类、显式端口、原子 I/O、有界保留、时间、检索与值辅助等底层原语与具体服务和传输适配器（adapter）解耦。点击下方任意子包即可查看入口用法、不变量与限制。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

这 22 个纯库包按职能划分了平台无关数据结构、I/O 安全、操作系统集成与浏览器安全辅助工具。

| 包目录 | 类型 | 职责 |
|---|---|---|
| [`atomic-write/`](atomic-write/README.zh.md) | `package-library` | 临时文件加原子重命名替换（`writeFileAtomic`）与跨进程写锁（`withFileLock`） |
| [`brand/`](brand/README.zh.md) | `package-library` | 重复安装安全的名义类型标记（`Branded`、`BrandedNumber`）与转换辅助函数 |
| [`chunked-list/`](chunked-list/README.zh.md) | `package-library` | 持久化仅追加 64 元素分片列表及 Zod 检查点校验 |
| [`code-language/`](code-language/README.zh.md) | `package-library` | 供客户端预览与宿主读取提示共享的文件扩展名到语法高亮语言映射表（`languageForPath`、`readLangHintForPath`） |
| [`crypto/`](crypto/README.zh.md) | `package-library` | 基于 `crypto.getRandomValues` 的浏览器及明文 HTTP 安全 `randomUUID()` 与分块 `bytesToBase64` |
| [`deque/`](deque/README.zh.md) | `package-library` | 均摊常数时间两端操作且支持稀疏缩容的环形双端队列 `Deque<T>` |
| [`error/`](error/README.zh.md) | `package-library` | 零依赖 `GameAgentError` 基类，携带稳定的机器可路由 `code` 与链式 `cause` |
| [`file-drag/`](file-drag/README.zh.md) | `package-library` | 导出文件名清洗（`resolveDragFileName`）、拖拽令牌常量与原生拖拽请求契约 |
| [`home-paths/`](home-paths/README.zh.md) | `package-library` | `$GAME_AGENT_HOME` 与 `$GAME_AGENT_AGENTS_HOME` 路径解析、XDG 分类、符号化展示名与 `canonicalizeWatchPath` |
| [`http-proxy/`](http-proxy/README.zh.md) | `package-library` | 出站代理策略解析与全局 `undici` 分发器安装 |
| [`launch-environment/`](launch-environment/README.zh.md) | `package-library` | 不可变分层启动环境快照（`process`、`project-env`、`user-env`）与 SSH 启动检测 |
| [`lazy-require/`](lazy-require/README.zh.md) | `package-library` | 相对于调用方解析的 `createLazyRequire`，仅缓存成功的 CommonJS 加载并允许失败重试 |
| [`native-command/`](native-command/README.zh.md) | `package-library` | 无 shell 的 `execFile` 执行器、系统路径/文本打开器、文件关联查询、XDG 桌面条目与 WSL 跨界处理 |
| [`output-retention/`](output-retention/README.zh.md) | `package-library` | 有界 `ItemRetainer` 与 UTF-8 安全 `TextRetainer`，附带精确省略元数据与提示格式化函数 |
| [`package-manifest/`](package-manifest/README.zh.md) | `package-library` | `package.json` 中 `gameAgent` 元数据与客户端模块清单的共享 TypeScript 类型声明 |
| [`ports/`](ports/README.zh.md) | `package-library` | 副作用注入端口（`Clock`、`Rng`、`IdSource`）及其系统实现与确定性测试实现 |
| [`ripgrep/`](ripgrep/README.zh.md) | `package-library` | 内置 `@vscode/ripgrep` 路径解析、`--no-config` 启动辅助与流式 `readRipgrepLines` |
| [`text-search/`](text-search/README.zh.md) | `package-library` | 多语言、忽略变音符号与字符宽度的 `TextSearchIndex`，结合词首模糊与子串分层打分 |
| [`time/`](time/README.zh.md) | `package-library` | 严格 RFC 3339 时刻与 IANA 时区解析、`Duration` 及有界 `Cron` / `RRule` 周期算术 |
| [`timeout/`](timeout/README.zh.md) | `package-library` | 超时上限裁剪、`deadline`、`idleWatchdog` 与基于 `AbortSignal` 的 `TimeoutReason` 归类 |
| [`values/`](values/README.zh.md) | `package-library` | 无损 JSON 校验与快照、`deepFreeze`、`WeakMapWithValues` 及流式 `PartialArguments` |
| [`workspace-path/`](workspace-path/README.zh.md) | `package-library` | 浏览器安全的 POSIX/Windows 工作区路径辅助、`game-agent-resource://file/…` URI 与媒体地址 |

<a id="related-documentation"></a>
## 相关文档

- [工作区包总览](../../packages/README.zh.md) — 分组索引与分层依赖矩阵（`util` 仅可依赖 `util` 与 `kernel`）。
- [测试策略](../../docs/testing.zh.md) — `@game-agent/ports` 如何支撑确定性测试与模拟运行。
- [系统架构](../../docs/architecture.zh.md) — 共享端口、网关（gateway）与认知层对本组原语的消费位置。

<a id="dev-note"></a>
## 开发备注

无。
