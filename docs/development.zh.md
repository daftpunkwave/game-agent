# 开发指南

[English](development.md) | 中文

本指南介绍 **game-agent** 的环境前置条件、工作区安装、TypeScript 复合项目编译、Typert 产物生成、日常门禁命令与仓库 CI（持续集成）校验。

## 前置条件

- **Node.js**：`^24.22.3 || >=26.13.1`。`pnpm-workspace.yaml` 启用了 `engineStrict: true`，因此 `pnpm install` 会拒绝不匹配的 Node.js 版本。
- **pnpm**：根目录 `package.json` 固定使用 `pnpm@12.21.0`。若系统尚未启用 `pnpm`，请先执行 `corepack enable`。
- **Git**：建议使用 2.26 及以上版本以支持 worktree 工作流。

在 Windows 上，请将代码检出目录、`pnpm install` 与构建／测试执行保持在同一文件系统内（原生 Windows NTFS 或 WSL 2 内部的 Linux 文件系统），避免跨 `/mnt/c` 读写。

## 首次环境搭建

在仓库根目录安装工作区依赖并运行完整校验套件：

```sh
pnpm install
pnpm check
```

如果本地离线仓库缓存已具备完整元数据，也可使用 `pnpm install --offline --frozen-lockfile` 跳过网络请求；常规联网安装会由 pnpm 校验 lockfile 供应链策略。

## 项目布局与编译机制

`packages/<group>/<name>` 下的每个包以及 `apps/<name>` 下的每个应用都是一个复合 TypeScript 项目，将 `src/` 编译输出到 `lib/`：

- **源码条件与编译产物**：每个 `package.json` 的 `exports` 均声明 `@game-agent/source`（指向 `./src/*.ts`，供 Vitest 与 Typert 生成器直接加载源码）、`types`（`./lib/*.d.ts`）以及 `default`（`./lib/*.js`，供 Node.js 运行时加载）。
- **相对导入后缀**：源码中的相对导入必须显式保留 `.ts` 扩展名（例如 `export * from './types.ts'`），TypeScript 编译器会在输出到 `lib/` 时将其改写为 `.js`。
- **项目引用与编译面**：根目录 `tsconfig.json` 是一个不含文件的解决方案，引用两个聚合配置。`tsconfig.host.json` 检查宿主代码、宿主测试与 `scripts/`；`tsconfig.client.json` 检查浏览器代码（基于 `tsconfig.base.client.json`，带 DOM 库与 React JSX）以及所有 `*.client.*` 测试。两者分开，是因为两个面会在内核 `Context` 的同一个键上声明类型不同的服务。`src/client/` 与宿主插件入口并存的包是双面包：它的 `tsconfig.json` 引用 `tsconfig.host.json`（输出到 `lib/`）和 `tsconfig.client.json`（输出到 `lib/client-face/`）。在 `package.json` 里声明 `gameAgent.client.platform: "node"` 的客户端包运行在 Node.js 中，例如连接到运行中宿主的终端客户端：它使用 `tsconfig.base.client-node.json`（客户端基础配置加 Node.js 类型），命令以 `bin` 入口提供，宿主代码以子进程运行它们，而不导入。`pnpm check:boundaries` 会拒绝跨面的导入或项目引用，并检查 `gameAgent.client` 声明。每当新增包或修改任意 `package.json` 中的工作区依赖后，都必须重新生成所有项目配置：

```sh
pnpm sync:projects
```

- **Typert 代码生成**：`pnpm build` 会先运行 `pnpm generate:typert`（即 `node --conditions=@game-agent/source --import tsx/esm scripts/generate-typert.ts`），再执行 `tsc -b tsconfig.json`。声明了 `./typert`（以及包含 `@Remote` 方法时的 `./remote`）的包会在此阶段生成 `lib/typert.host.*` 与 `lib/typert.remote-client.*` 产物。

## 日常命令

| 命令 | 用途 |
|---|---|
| `pnpm build` | 生成 Typert 产物并对两个编译面执行 `tsc -b tsconfig.json`：全部包、应用、测试与脚本 |
| `pnpm test` | 通过 `@game-agent/source`（直接读取 `src/`，无需先构建）运行 Vitest 测试套件 |
| `pnpm check:boundaries` | 校验声明依赖、运行时依赖使用情况、导出入口限制、依赖无环图、分层规则、认知包 I/O 禁止、MCP 隔离、宿主面与客户端面分离以及 `tsconfig.json` 同步状态 |
| `pnpm check:headers` | 校验源码文件头（`Responsibilities`、`Contracts`、`Constraints` 或配置的豁免前缀）并禁止 `console.log`、`debugger` 与残留标记 |
| `pnpm check:notices` | 校验 `THIRD_PARTY_NOTICES.md` 与实际运行时第三方依赖及 `.github/dependency-review-config.yml` 许可一致（`pnpm sync:notices` 可重写表格） |
| `pnpm check:docs` | 执行全部双语配对、段落折行、相对链接／锚点、字数预算、摘要长度与文档规范门禁 |
| `pnpm check:smoke` | 在 Node.js 下导入每个已编译包的运行时入口并执行 `apps/cli/lib/main.js help` |
| `pnpm check:static` | 不构建，汇总静态门禁与检查器回归 |
| `pnpm check:runtime` | 执行分开的源码、构建、冒烟、无密钥集成与产物车道 |
| `pnpm check:plan --base origin/main` | 说明受影响门禁、套件、平台和指纹 |
| `pnpm check:affected --base origin/main` | 执行适用静态与快速源码检查，添加 `--certify` 执行当前平台重型验证 |
| `pnpm check:final-smoke` | 构建后运行有时限的编译 CLI 模拟 |
| `pnpm check` | 先执行 `check:static`，再执行 `check:runtime` |
| `pnpm check:conventions` | 校验 `origin/main..HEAD` 范围内提交信息的 Conventional Commits 与英文规范 |
| `pnpm game-agent <args...>` | 在 `pnpm build` 后运行已编译的 CLI（`node apps/cli/lib/main.js`） |

## 双语文档同步工作流

每当修改配对文档的英文或中文任一侧时，必须在同一变更内更新对侧文件并重新记录按分节索引的伴随记录（sidecar record）：

```sh
pnpm run verify:translation-pairing --write <pair>
pnpm check:docs
```

运行 `pnpm run verify:translation-pairing --list` 可查看全仓库文档的配对状态。

## CI 工作流

PR 必须通过 `hygiene`、`check (ubuntu-latest)`、`conventions` 和 `dependency-review`。check 汇总选定的快检和显式获批认证，适用的 Windows 验证在合并前完成，不在 main 重跑全量。main 接收匹配凭据并运行短最终冒烟。[GitHub 配置](../.github/WORKFLOWS.zh.md) 负责原生审批、结果复用、覆盖率和缺失凭据处理；[质量门禁](../.agents/rules/review/gates-and-triage.md#1-repository-defined-gates)负责执行约束。
