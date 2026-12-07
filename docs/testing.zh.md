# 测试策略

[English](testing.md) | 中文

本文档说明 **game-agent** 的测试架构、Vitest 执行车道、确定性（deterministic）约束以及按变更范围分层的本地验证要求。完整的测试评审清单见 [verification-and-testing.md](../.agents/rules/testing/verification-and-testing.md)。

## 测试解析与 Vitest 车道

[`vitest.config.ts`](../vitest.config.ts) 自动发现所有匹配 `packages/*/*/tests/**/*.{test,spec}.ts` 与 `apps/*/tests/**/*.{test,spec}.ts` 的测试文件。工作区包通过 `@game-agent/source` 导出条件直接解析到 `src/`，因此快速源码测试无需预先构建即可运行。使用生成的 Remote 绑定的集成测试要求先生成和编译，并在获批车道中运行。标准装饰器通过 TypeScript 预处理钩子降级转换，[`scripts/test-setup.ts`](../scripts/test-setup.ts) 则会在测试模块加载前清理宿主机代理环境变量。

Vitest 通过独立的 `forks` 工作进程池运行两条测试车道：

- **`default`**：运行常规包与 CLI（命令行界面）测试套件，使用 `forks` 进程池以规避 Node.js 24 在 worker thread 中的 CommonJS 词法分析异常。
- **`process-bound`**：运行通过 Node.js VM API（`--experimental-vm-modules`）加载模块的测试套件，覆盖 JSONL 持久化、子进程派生／退出、`time-context`、`app-boot`、`workflow-ptc` 与 `ptc-runtime-node` 导入测试。

平台相关排除规则确保系统耦合测试各自运行在合适的平台上：Windows 上跳过依赖真实 POSIX shell／沙箱／子进程语义的套件以及 4,800 组目录链接解析矩阵测试（由 Linux CI 执行），而 Linux CI 上会跳过一条依赖真实 PowerShell 的持久终端套件（交由 Windows 覆盖）。此外，提权运行环境下的 Windows CI 也会跳过普通权限用户 ACL 拒绝测试，这类测试在开发者本地非提权环境下运行。

## 确定性与注入端口

`protocol`、`behavior`、`core`、`fleet` 与 `boot` 中的核心算法绝不允许直接读取系统时钟、`Math.random()`、`crypto.randomUUID()` 或 `process.env`，而必须通过 [`@game-agent/ports`](../packages/util/ports/README.zh.md) 显式注入以下端口：

- **`ManualClock`**：在无需真实等待的前提下精确推进加速模拟的游戏时间。
- **`SeededRng`**（mulberry32）：提供可复现的抖动（jitter）与灰度比例随机序列。
- **`SequentialIds`**：生成可预测的指令、关联与审计 id。

## 测试替身与边界真实性

- 仅对外部或非确定性边界使用 mock（`TransportAdapter` 桩、`ScriptedModelAdapter`、`@game-agent/llm-mock-server`、`@game-agent/llm-replay`、`@game-agent/agent-loop-testkit`、`@game-agent/tool-testkit`）；下游的网关、账本、收件箱、行为树校验与 kernel（插件内核）注册表一律保持真实实现。
- 必须显式测试失败与异常路径：被拒指令、发送抛错产生的 `in-doubt`（状态存疑）、超期意图对账（reconciliation）、配额耗尽、`UntrustedText` 注入标记、三段式可见性裁剪（确认 `intel` 或未白名单字段绝不透出）以及 kernel fiber 卸载清理。

## 分层验证要求

本地运行与改动范围匹配的检查集合：

| 改动范围 | 必需本地验证 |
|---|---|
| 仅文档变更（`*.md`、`*.i18n.yaml`） | `pnpm check:docs` 与 `git diff --check` |
| 仅注释或文件头变更 | `pnpm build`、`pnpm check:boundaries`、`pnpm check:headers` |
| 运行时代码、依赖或脚本变更 | 迭代时运行 `pnpm check:affected --base origin/main`；`--certify` 增加当前平台构建、集成和产物车道；合并前验证计划选定的全部平台 |
| 提交信息与 PR 元数据 | `pnpm check:conventions` |

## 冒烟校验

`pnpm check:smoke` 在纯 Node 中加载编译 `lib/` 导出、包命令及 CLI 帮助。`pnpm check:final-smoke` 两次运行固定的一小时 CLI 模拟，断言确定性输出、意图接受、可见字段白名单及自然退出。两者都不接受源码解析覆盖，缺少构建产物则失败。main 接收已认证产物而不重新构建，并针对运行时变更执行最终冒烟；该工作流由 [GitHub 配置](../.github/WORKFLOWS.zh.md) 负责。

## 端到端套件

[scripts/check/source/suites.ts](../scripts/check/source/suites.ts) 中的 CI 清单将每个 E2E 分类为无密钥源码集成、编译产物或可选外部认证；未分类 E2E 会使计划失败。`pnpm test:source` 执行快速源码车道，`pnpm test:integration` 执行重型无密钥源码车道，`pnpm test:artifacts` 执行构建产物车道。选定范围作为配置数据传入，不拼接长参数列表。必需集成／产物用例不能静默跳过，可选 MCP 参考服务器用例单独标识。源码和产物执行会清理模型凭据。快速源码子进程和 worker 仅继承 `--conditions=@game-agent/source`；获批集成与产物车道移除该全局标志，使显式源码／编译子进程保持各自启动契约，缺少编译入口时不能静默回退到源码。

[`vitest.e2e.config.ts`](../vitest.e2e.config.ts) 保留为显式按需的环境相关运行，不作为常规 CI 入口。先执行 `pnpm build`，再运行：

```bash
pnpm exec vitest run --config vitest.e2e.config.ts [<file or directory> ...]
```

每个套件在缺少前提条件时会自行跳过，因此直接运行即可看出哪些套件实际执行了：

| 套件需要 | 示例 | 提供方式 |
|---|---|---|
| 仅需本仓库 | `time-context`、`goal`、`timeline` 进程重启、JSONL 与 SQLite 双进程所有权、`mcp-client` 的夹具服务器、脚本化的 `auto-review` | — |
| 编译后的 `lib/` 产物 | `*.built.e2e.ts`、`built-*.e2e.ts`、`ptc-runtime-node`、`subprocess-local` 运行器、迁移校验器 | 先执行 `pnpm build` |
| 真实模型 | `agent-instructions`、`request-cache`、`fs-tools`、`spawn-in-process`、`workflow-ptc.e2e.ts` | 在环境变量或被 git 忽略的根目录 `.env` 中设置 `MODEL_API_KEY` 与 `MODEL_BASE_URL`；套件使用模型 id `example-flash` |
| Linux 沙箱后端 | `sandbox-local` 与 `bash-sandbox` 的 bubblewrap、Landlock 套件 | 装有 `bwrap` 的 Linux，或 Landlock 启动器；`packed-install` 还需要本仓库未附带的 `native/system` 包 |
| Windows ACL 运行器 | `pwsh-sandbox` 的 ACL 限制 | 装有 PowerShell 7 的 Windows，以普通用户身份运行 |
| 外部程序 | `mcp-client` 的参考服务器套件；打包后的 PTC 载体 | `GAME_AGENT_MCP_REFERENCE_BIN`（见文件头）；`GAME_AGENT_PACKAGED_RUNTIME` |

没有模型凭据时，配置会把 `MODEL_BASE_URL` 指向一个不可路由的本地地址，因为无密钥套件启动的 profile 会配置 Messages 适配器，但实际由脚本化模型应答。设置 `GAME_AGENT_AUTO_REVIEW_CERTIFICATION=1` 后，`auto-review` 改用真实审查模型。真实模型调用的时限为 120 秒并重试两次；`GAME_AGENT_E2E_MAX_WORKERS`（默认 4）限制并行文件数。在负载较高的开发机上，从源码启动 profile 的套件可能超过 30 秒的进程时限；设置 `GAME_AGENT_EXAMPLE_MODE=lib` 可改为从编译产物启动。
