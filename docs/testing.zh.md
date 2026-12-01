# 测试策略

[English](testing.md) | 中文

本文档说明 **game-agent** 的测试架构、Vitest 执行车道、确定性（deterministic）约束以及按变更范围分层的本地验证要求。完整的测试评审清单见 [verification-and-testing.md](../.agents/rules/testing/verification-and-testing.md)。

## 测试解析与 Vitest 车道

[`vitest.config.ts`](../vitest.config.ts) 自动发现所有匹配 `packages/*/*/tests/**/*.{test,spec}.ts` 与 `apps/*/tests/**/*.{test,spec}.ts` 的测试文件。工作区包通过 `@game-agent/source` 导出条件直接解析到 `src/`，因此单元与集成测试无需预先构建即可运行。标准装饰器通过 TypeScript 预处理钩子降级转换，[`scripts/test-setup.ts`](../scripts/test-setup.ts) 则会在测试模块加载前清理宿主机代理环境变量。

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
| 运行时代码、依赖或脚本变更 | 迭代期间运行定向 `vitest`，最终修改完成后运行完整 `pnpm check` |
| 提交信息与 PR 元数据 | `pnpm check:conventions` |

## 冒烟校验

`pnpm check:smoke` 验证编译后的 `lib/` 产物能够在纯 Node.js 下正常加载（捕获源码解析模式下的 Vitest 无法暴露的导出缺失或构建遗漏问题），并执行 `apps/cli/lib/main.js help`。
