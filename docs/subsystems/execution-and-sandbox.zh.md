# 执行与沙箱子系统

[English](execution-and-sandbox.md) | 中文

执行与沙箱（sandbox）包族通过**能力 seam** 将抽象服务契约与宿主机本地实现及操作系统级进程隔离解耦，覆盖文件系统、shell、子进程、PTC 与后台任务。

## 文件系统、Shell 与操作系统沙箱隔离

| 包分组 | 能力 seam（`ctx.*`） | 提供方与策略包 |
|---|---|---|
| [`fs`](../../packages/fs/README.zh.md) | `ctx.fs`（`fs/write-intent`、`fs/edit-intent`、`fs/delete-intent`、`fs/observed`） | `fs-local`、`fs-sandbox`（将写操作限定在工作区与临时根目录内）、`fs-observation-policy`（先读后改守护）、`fs-patch`、`tool-fs`、`tool-fs-search`（`@vscode/ripgrep`）、`tool-str-replace-editor` |
| [`sandbox`](../../packages/sandbox/README.zh.md) | `ctx.sandbox`、`ctx.sandboxPolicy` | `sandbox-local`（Linux 上依次探测 `bwrap`/Landlock，macOS 使用 Seatbelt，Windows 基于 `sandbox-windows-acl` 受限令牌运行，失败默认关闭放行） |
| [`subprocess`](../../packages/subprocess/README.zh.md) | `ctx.subprocess` | `subprocess-local`，内置敏感环境变量清理（`SENSITIVE_ENV_PATTERN`、`scrubbedParentEnv`）、受限输出 spill 落盘及 `win32-process` Job Object 原语 |
| [`shell`](../../packages/shell/README.zh.md) 与 [`terminal`](../../packages/terminal/README.zh.md) | `ctx.shell`、`ctx.shellEnv`、`ctx.terminals` | `bash-local`、`bash-sandbox`、`pwsh-local`、`pwsh-sandbox`、持久化 PTY `terminal-bash` 与模型工具（`tool-bash`、`tool-pwsh`、`*-persistent`） |

## 程序化工具调用、Spill 落盘、后台任务与基础库

| 包分组 | 核心职责 | 主要包 |
|---|---|---|
| [`ptc-runtime`](../../packages/ptc-runtime/README.zh.md) | 针对异步宿主绑定运行模型编写的 PTC 程序 | `ptc-runtime`（`ctx.ptcRuntime`）、`ptc-runtime-node`（`NodePtcRuntime`） |
| [`spill`](../../packages/spill/README.zh.md) | 按 token 预算裁剪超长工具输出并落盘为可检索路径 | `spill`（`ctx.spillStore`）、`spill-local`、`spill-policy` |
| [`jobs`](../../packages/jobs/README.zh.md) 与 [`subagent`](../../packages/subagent/README.zh.md) | 后台进程管理与进程内 subagent 派生/分叉执行 | `jobs`、`jobs-local`、`tool-jobs`、`subagent`、`subagent-spawn-in-process`、`subagent-fork-in-process`、`tool-subagent*` |
| [`workflow`](../../packages/workflow/README.zh.md)、[`mcp`](../../packages/mcp/README.zh.md)、[`web`](../../packages/web/README.zh.md)、[`deliverables`](../../packages/deliverables/README.zh.md) | 沙箱化 PTC 多智能体编排、非游戏 MCP 服务器工具、可替换网页检索/抓取与轮次交付物追踪 | `workflow`、`workflow-ptc`、`tool-workflow`、`mcp-client`、`mcp-resources`、`mcp-manager`、`web`、`web-fetch-http`、`tool-web`、`deliverable-file-references`、`tool-present`、`workspace-changes` |
| [`workspace`](../../packages/workspace/README.zh.md)、[`native`](../../packages/native/README.zh.md)、[`util`](../../packages/util/README.zh.md) | 工作区标识、系统探针、显式端口（port）与基础设施原语 | `workspace`、`native/system`、`util/ports`（`Clock`、`Rng`、`IdSource`）、`util/error`、`util/atomic-write`、`util/home-paths`、`util/ripgrep` |
