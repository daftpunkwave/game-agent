---
description: "native 包分组：提供 Linux Landlock 运行器定位与 POSIX flock 文件锁的低层级系统辅助库。"
kind: "package-group"
---

# `native/` — 原生系统辅助库

[English](README.md) | 中文

## 概述

`native` 分组将与操作系统紧密相关的 FFI 调用与原生可执行文件探测封装在精简、可独立测试的库中。当前包含 [`@game-agent/native-system`](system/README.zh.md)，用于定位与探测 Linux Landlock 沙箱启动器，并提供非阻塞 POSIX `flock` 独占文件锁原语。

## 目录

- [包列表](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包列表

`packages/native/` 下包含一个直接工具库：

| 包目录 | 职责 |
|---|---|
| [`system/`](system/README.zh.md) | `@game-agent/native-system` — Linux Landlock 启动器定位（`./landlock-run`）与 POSIX 独占锁（`./flock`） |

<a id="related-documentation"></a>
## 相关文档

- [`packages/`](../README.zh.md) — 工作区包索引与分层规则。
- [`sandbox/`](../sandbox/README.zh.md) — 消费 `./landlock-run` 的本地沙箱实现。
- [执行与沙箱子系统](../../docs/subsystems/execution-and-sandbox.zh.md) — 操作系统级进程隔离总览。

<a id="dev-note"></a>
## 开发备注

无。
