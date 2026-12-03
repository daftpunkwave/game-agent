---
description: "packages/ 下 50 个工作区包分组的总索引与分层依赖规则。"
kind: "package-group"
---

# `packages/` — 工作区包分组

[English](README.md) | 中文

## 概述

全部 292 个 `@game-agent/*` 工作区包按 50 个职能分组存放在 `packages/<group>/<name>` 下。游戏协议与核心运行时组遵守由 `pnpm check:boundaries` 强制校验的单向分层规则，其余微内核能力插件组遵守显式导出、无环依赖与源码引用一致性检查。点击下表中的任意分组页面即可查看直属包清单、服务键与边界约定。

## 目录

- [分层规则](#layer-rules)
- [包分组总览](#package-groups)
- [开发备注](#dev-note)

-----

<a id="layer-rules"></a>
## 分层规则

任何跨包导入都必须命中目标 `package.json` 声明的 `exports` 入口、与 `tsconfig.json` 工程引用保持同步（`pnpm sync:projects`）、构成有向无环图，且所有运行时依赖均须被源码实际使用。协议与核心运行时组额外受限于下表矩阵：

| 分组 | 允许依赖的分组 | 分层说明 |
|---|---|---|
| `kernel`、`util` | 仅同组（`util` 可用 `kernel`） | 基础设施、显式端口、不可变值与错误基类 |
| `protocol`、`telemetry`、`behavior`、`transport` | `kernel`、`util`、`protocol`（`protocol` 可用 `telemetry`） | `@modelcontextprotocol/*` 仅限于 `transport` 与 `mcp` 能力分组；`behavior` 禁止 Node I/O |
| `core` | `kernel`、`util`、`protocol`、`telemetry`、`behavior`、`core` | `decision` 与 `agent-runtime` 严禁直接网络、文件或进程 I/O |
| `llm` | `kernel`、`util`、`protocol`、`core` | 将厂商模型 SDK 隔离在 `ModelAdapter` / `LlmRuntime` 背后 |
| `fleet` | `kernel`、`util`、`protocol`、`behavior` | 运维集群状态、灰度发布与原子持久化 |
| `boot` | `kernel`、`util`、`protocol`、`telemetry`、`behavior`、`core` | Profile 引导加载、命令行透传与 `GameAgentHost` |

其余微内核能力插件分组只需遵守显式导出与无环依赖规则，不受上表 10 个分层组的跨组限制。

<a id="package-groups"></a>
## 包分组总览

每个分组目录均配有双语地图，列出该组下全部工作区包：

| 分组 | 职能焦点 | 包数量 |
|---|---|---|
| [`protocol/`](protocol/README.zh.md) | 游戏协议词汇、单一入站/出站网关、收件箱、意图账本 | 4 |
| [`behavior/`](behavior/README.zh.md) | `game-agent.tree/v1` 行为树（behavior tree）校验与步进执行器 | 1 |
| [`transport/`](transport/README.zh.md) | 游戏接入的两端：`TransportAdapter` 适配器实现（`transport-mcp`、`transport-simulated`）、MCP 游戏服务端绑定，以及模拟游戏与其服务端 | 5 |
| [`fleet/`](fleet/README.zh.md) | 批量 agent 档案、灰度发布、接管租约与审计 | 1 |
| [`telemetry/`](telemetry/README.zh.md) | 结构化追踪记录与 OpenTelemetry 日志通道 | 2 |
| [`kernel/`](kernel/README.zh.md) | 响应式 `Context`、加载器、YAML 包含、schema、HMR 与定时器 | 9 |
| [`core/`](core/README.zh.md) | `AgentRuntime`、`DecisionEngine`、agent 循环、工具、系统提示词与作用域 | 11 |
| [`boot/`](boot/README.zh.md) | Profile 启动器、应用宿主、命令行透传、配置编辑器与热重载 | 5 |
| [`bundle/`](bundle/README.zh.md) | 声明式 `base`、`headless`、`host-app`、`sdk-app`、`sdk-minimal` 与 `web-app` 组合包 | 6 |
| [`llm/`](llm/README.zh.md) | LLM 运行时、Messages 与 OpenAI 兼容适配器、认证、重试与计量 | 8 |
| [`credentials/`](credentials/README.zh.md) | 凭证存储 seam、本地密钥库与宿主授权 | 3 |
| [`guard/`](guard/README.zh.md) | 重复工具调用提醒与执行超时守卫 | 2 |
| [`session/`](session/README.zh.md) | 格式迁移、JSONL/SQLite 持久化、投影缓存、消息引用与工作目录 | 20 |
| [`session-query/`](session-query/README.zh.md) | 会话读取与检索、SQLite FTS5 后端、列表工具与日志导出 | 4 |
| [`compaction/`](compaction/README.zh.md) | 上下文压缩摘要、图片卸载、结果裁剪与 `/compact` 命令 | 5 |
| [`context/`](context/README.zh.md) | 工作区指令加载、`@file`/会话引用与当前时间上下文 | 5 |
| [`preset/`](preset/README.zh.md) | Agent 预设配置、注册表与人格设定插件 | 3 |
| [`goal/`](goal/README.zh.md) | 多轮自主目标驱动、轮次驱动器与相关命令工具 | 4 |
| [`schedule/`](schedule/README.zh.md) | Cron 与一次性定时调度服务及工具 | 2 |
| [`todo/`](todo/README.zh.md) | 会话待办事项管理工具 | 1 |
| [`interaction/`](interaction/README.zh.md) | 用户审批、澄清提问、动作卡片、斜杠命令与权限预设 | 6 |
| [`feedback/`](feedback/README.zh.md) | 消息反馈采集服务与命令 | 2 |
| [`attachment/`](attachment/README.zh.md) | 内容寻址附件接口与本地持久化存储 | 2 |
| [`fs/`](fs/README.zh.md) | 文件系统 seam、本地/沙箱后端、观测策略与读写检索工具 | 8 |
| [`shell/`](shell/README.zh.md) | Shell seam、环境变量注册表、本地/沙箱 bash 与 pwsh 执行器及工具 | 10 |
| [`sandbox/`](sandbox/README.zh.md) | 进程沙箱策略、各平台运行器与 Windows ACL 受限令牌实现 | 4 |
| [`subprocess/`](subprocess/README.zh.md) | 子进程 seam、环境变量清洗运行器与 Win32 Job Object 原语 | 3 |
| [`terminal/`](terminal/README.zh.md) | 归属隔离的持久化 PTY 会话服务与 bash 后端 | 2 |
| [`ptc-runtime/`](ptc-runtime/README.zh.md) | 程序化工具调用（PTC）运行时 seam 与 Node 求值器 | 2 |
| [`spill/`](spill/README.zh.md) | Spill 存储 seam、本地落盘后端与 token 预算保留策略 | 3 |
| [`jobs/`](jobs/README.zh.md) | 后台任务追踪 seam、本地运行器与任务工具 | 3 |
| [`subagent/`](subagent/README.zh.md) | 进程内 subagent 派生/分叉引擎与控制工具 | 5 |
| [`mcp/`](mcp/README.zh.md) | MCP 客户端桥接、共享资源工具与由设置驱动的服务器管理器 | 3 |
| [`workflow/`](workflow/README.zh.md) | 工作流引擎接口、沙箱化 Node.js 引擎与 workflow 工具 | 3 |
| [`web/`](web/README.zh.md) | 网页提供方注册表、匿名 HTTP(S) 抓取与网页搜索/抓取工具 | 3 |
| [`deliverables/`](deliverables/README.zh.md) | 文件引用指引、present 工具与按轮工作区改动 | 3 |
| [`experimental/`](experimental/README.zh.md) | 按需启用的宿主插件与浏览器视图：审查、检视、运行度量、历史、时间线与 webhook | 8 |
| [`workspace/`](workspace/README.zh.md) | 当前活跃工作区解析与目录上下文服务 | 1 |
| [`native/`](native/README.zh.md) | 宿主机操作系统信息辅助原语 | 1 |
| [`api/`](api/README.zh.md) | 远程网关、方法级权限控制与领域 BFF 控制器 | 9 |
| [`sdk/`](sdk/README.zh.md) | Stdio JSON-RPC 线协议、独立服务端插件与 TypeScript 客户端 | 3 |
| [`typert/`](typert/README.zh.md) | 类型反射协议、AST 生成器、运行时注册表与自动挂载加载器 | 4 |
| [`host/`](host/README.zh.md) | HTTP/HTTPS 服务、令牌鉴权、目录选择器、静态前端与插件盘点 | 5 |
| [`client/`](client/README.zh.md) | 宿主侧 RPC 连接、浏览器/Node 客户端载体、终端接入、同步配置、存储、上传与浏览器 UI 插件 | 59 |
| [`settings/`](settings/README.zh.md) | 分层运行时设置领域服务 | 1 |
| [`storage/`](storage/README.zh.md) | 分域键值存储 seam 及 JSON/SQLite 后端 | 4 |
| [`identity/`](identity/README.zh.md) | 匿名安装标识生成与持久辅助 | 1 |
| [`skill/`](skill/README.zh.md) | 技能发现 seam、文件系统加载器与模型工具 | 3 |
| [`test-support/`](test-support/README.zh.md) | 确定性测试套件、jsdom 客户端测试运行时、模拟/回放 LLM 服务、Remote 流量 mock 与 Loader 冒烟助手 | 8 |
| [`util/`](util/README.zh.md) | 原子写入、错误基类、显式端口、时间、加密、ripgrep 与值辅助工具 | 22 |

<a id="dev-note"></a>
## 开发备注

无。
