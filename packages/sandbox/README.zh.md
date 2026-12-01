---
description: "sandbox 包分组：同主机进程沙箱 seam、按会话策略解析、操作系统运行器链与 Windows ACL 受限令牌支持。"
kind: "package-group"
---

# sandbox/ — 进程沙箱与策略

[English](README.md) | 中文

## 概述

`sandbox/` 包分组为 `@game-agent/fs` 与 `@game-agent/shell` 工具提供共享的同主机进程沙箱隔离与文件作用策略解析。`@game-agent/sandbox` 定义 `ctx.sandbox` Service Definition、提权提示标记与可写根目录推导工具；`@game-agent/sandbox-policy` 持有 `ctx.sandboxPolicy`、按会话 `sandbox/mode` 覆盖与提示词策略上下文；`@game-agent/sandbox-local` 通过 `bwrap`、`landlock-run`、macOS `sandbox-exec` 或 Windows ACL 运行器包装命令；`@game-agent/sandbox-windows-acl` 实现 Windows `WRITE_RESTRICTED` 令牌库与独立运行器。本沙箱仅约束文件写入，不隔离网络与进程可见性。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

四个包分别负责抽象沙箱 seam、共享策略解析、本地运行器选择与 Windows ACL 原语：

| 包目录 | 角色 / 键 | 职责 |
|---|---|---|
| [`sandbox/`](sandbox/README.zh.md) | `ctx.sandbox` | 抽象 `SandboxProvider` seam、`SandboxMode` 词汇表、提权审批流程、可写根目录辅助函数与失败分类器 |
| [`sandbox-policy/`](sandbox-policy/README.zh.md) | `ctx.sandboxPolicy` | 部署回退配置、按会话 `sandbox/mode` 投影、额外可写目录注册与 `sandbox:policy` 上下文注入 |
| [`sandbox-local/`](sandbox-local/README.zh.md) | `LocalSandboxProvider`（`ctx.sandbox`） | 跨平台运行器链（Linux 为 `bwrap` → Landlock、macOS 为 Seatbelt、Windows 为 ACL）及快速失败探测 |
| [`sandbox-windows-acl/`](sandbox-windows-acl/README.zh.md) | 库包 + `./runner` | Windows `WRITE_RESTRICTED` 令牌、能力 SID ACL 授权、独立运行器入口与 ACL 诊断 skill（技能） |

<a id="related-documentation"></a>
## 相关文档

- [执行与沙箱子系统](../../docs/subsystems/execution-and-sandbox.zh.md) — 梳理沙箱隔离与文件系统、Shell、子进程及终端层之间的协作关系。
- [`@game-agent/subprocess`](../subprocess/subprocess/README.zh.md) — 在启动受限子进程时消费 `ctx.sandbox.confine()`。
- [`@game-agent/fs-sandbox`](../fs/fs-sandbox/README.zh.md) — 消费 `ctx.sandboxPolicy` 与 `writableRoots()` 以执行进程内文件系统围栏。
- [工作区包分组](../README.zh.md) — 仓库分组布局与边界规则。

<a id="dev-note"></a>
## 开发备注

无。
