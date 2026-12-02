# 仓库脚本与质量门禁（`scripts/`）

[English](README.md) | 中文

`scripts/` 目录存放仓库的构建生成器、TypeScript 项目引用同步工具、架构边界检查器与双语文档质量门禁（quality gate）。

## 构建与工作区门禁

| 脚本 | 命令 | 职责 |
|---|---|---|
| [`generate-typert.ts`](generate-typert.ts) | `pnpm generate:typert` | 在 `tsc -b` 之前生成 Typert 宿主反射与 Remote 客户端模块 |
| [`sync-projects.ts`](sync-projects.ts) | `pnpm sync:projects` | 按编译面重新生成根解决方案、宿主与客户端两个聚合配置以及各包的项目配置；Node 客户端包（`gameAgent.client.platform: "node"`）使用 `tsconfig.base.client-node.json`（`--check` 仅校验是否最新） |
| [`check-boundaries.ts`](check-boundaries.ts) | `pnpm check:boundaries` | 校验声明依赖、未使用的运行时依赖、导出入口限制、依赖无环图、分层规则、认知包 I/O 禁止、MCP SDK 隔离，并经 [`compiler-faces.ts`](compiler-faces.ts) 校验宿主面与客户端面分离以及 `gameAgent.client` 声明规则 |
| [`check-headers.ts`](check-headers.ts) | `pnpm check:headers` | 强制源码文件头包含 `Responsibilities`、`Contracts`、`Constraints`（或按例外清单检查），并禁止残留标记与 `console.log` |
| [`check-notices.ts`](check-notices.ts) | `pnpm check:notices` | 校验 [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) 与实际运行时依赖及许可白名单一致（`pnpm sync:notices` 可重写） |
| [`check-smoke.ts`](check-smoke.ts) | `pnpm check:smoke` | 在 Node.js 下逐一导入每个已编译包的运行时入口，以 `--help` 运行每个包的 `bin`，并执行 `apps/cli/lib/main.js help` |
| [`check-conventions.ts`](check-conventions.ts) | `pnpm check:conventions` | 校验提交信息、PR（Pull Request）标题与描述的 Conventional Commits 及英文规范 |
| [`test-setup.ts`](test-setup.ts) | Vitest `setupFiles` | 在测试模块加载前清理宿主机代理环境变量以保证测试隔离性 |

## 文档质量门禁

| 脚本 | 命令 | 职责 |
|---|---|---|
| [`check-docs.ts`](check-docs.ts) | `pnpm check:docs` | 顺序执行下方全部六项文档门禁 |
| [`verify-translation-pairing.ts`](verify-translation-pairing.ts) | `pnpm run verify:translation-pairing` | 强制校验完整的 `.md`／`.zh.md`／`.i18n.yaml` 三件套、语言切换行、结构一致性与分节哈希（支持 `--list`、`--write`） |
| [`verify-md-wrap.ts`](verify-md-wrap.ts) | `pnpm run verify:md-wrap` | 拒绝手写 Markdown 中的多行硬折行正文段落 |
| [`verify-md-links.ts`](verify-md-links.ts) | `pnpm run verify:md-links` | 校验所有相对 Markdown 链接、图片路径与 `#fragment` 锚点均可解析 |
| [`verify-doc-budgets.ts`](verify-doc-budgets.ts) | `pnpm run verify:doc-budgets` | 校验 [`doc-budgets.manifest.json`](doc-budgets.manifest.json) 中声明的 `wc -w` 词数上限 |
| [`verify-package-readme-summaries.ts`](verify-package-readme-summaries.ts) | `pnpm run verify:package-readme-summaries` | 强制校验英文包及分组 README 的 `## Summary` 不超过 100 词 |
| [`verify-doc-standard.ts`](verify-doc-standard.ts) | `pnpm run verify:doc-standard` | 校验包／分组／目录 README 覆盖率、frontmatter 的 `kind`／`description` 及规范模板章节 |

共享解析与配对逻辑位于 [`markdown-parser.ts`](markdown-parser.ts)、[`doc-corpus.ts`](doc-corpus.ts) 与 [`translation-pairing.ts`](translation-pairing.ts)，排除清单位于 [`translation-pairing.manifest.json`](translation-pairing.manifest.json)。
