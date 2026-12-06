# 仓库脚本与质量门禁（`scripts/`）

[English](README.md) | 中文

本目录包含构建生成器与验证入口。`check/` 下的实现区分变更计划、静态策略、源码测试、产物和 CI 凭据，原根目录脚本路径保持兼容。[GitHub 配置](../.github/WORKFLOWS.zh.md) 负责触发规则和审批。

## 构建与工作区门禁

| 脚本 | 命令 | 职责 |
|---|---|---|
| [`generate-typert.ts`](generate-typert.ts) | `pnpm generate:typert` | 在 TypeScript 编译前生成反射与 Remote 绑定。 |
| [`sync-projects.ts`](sync-projects.ts) | `pnpm sync:projects`、`pnpm check:projects` | 重新生成或检查包引用与宿主／客户端编译面。 |
| [`check-boundaries.ts`](check-boundaries.ts) | `pnpm check:boundaries` | 强制依赖声明、公共入口、无环、分层、认知 I/O 和编译面隔离。 |
| [`check-headers.ts`](check-headers.ts) | `pnpm check:headers` | 校验文件头，拒绝遗留调试语句与任务标记。 |
| [`check-notices.ts`](check-notices.ts) | `pnpm check:notices` | 使运行时依赖和 SPDX 许可表达式与 notices 和获批策略一致。 |
| [`check-smoke.ts`](check-smoke.ts) | `pnpm check:smoke` | 不使用源码解析，加载编译导出并运行包命令及 CLI 帮助。 |
| [`check-conventions.ts`](check-conventions.ts) | `pnpm check:conventions` | 校验提交和 PR 元数据规范。 |

## 变更计划与执行

| 实现 | 命令或调用方 | 职责 |
|---|---|---|
| [`check/plan/plan.ts`](check/plan/plan.ts) | `pnpm check:plan --base origin/main` | 说明变更文件、受影响包、选定套件／平台、排除前置条件及输入指纹。 |
| [`check/plan/impact.ts`](check/plan/impact.ts) | 计划 | 遍历基线与当前依赖图，包括测试依赖和跨包相对导入。 |
| [`check/static/run.ts`](check/static/run.ts) | `pnpm check:static` | 不构建，汇总独立静态门禁的失败和耗时。 |
| [`check/source/run.ts`](check/source/run.ts) | CI 与车道命令 | 仅运行选定套件，保存报告，拒绝必需集成／产物测试为空或被跳过。 |
| [`check/source/suites.ts`](check/source/suites.ts) | 计划与运行器 | 显式分类源码、无密钥集成、编译产物和外部前置条件。 |
| [`check/ci/affected.ts`](check/ci/affected.ts) | `pnpm check:affected --base origin/main` | 运行适用静态与快速源码检查；`--certify` 另外执行当前平台重型车道。 |
| [`check/ci/tooling.ts`](check/ci/tooling.ts) | `pnpm check:tooling` | 执行检查器／计划／凭据的 node:test 回归套件。 |
| [`check/ci/receipt.ts`](check/ci/receipt.ts) | 认证 | 将平台结果绑定到输入和产物字节，拒绝缺失或过时的必需凭据。 |
| [`check/ci/reuse.ts`](check/ci/reuse.ts) | PR 计划 | 只接受输入匹配且 API 作业结论覆盖必需范围的同 PR 成功运行。 |
| [`check/ci/intake.ts`](check/ci/intake.ts) | main 凭据 | 恢复编译产物前检查 squash 树一致性和成功来源。 |
| [`check/artifacts/final-smoke.ts`](check/artifacts/final-smoke.ts) | `pnpm check:final-smoke` | 两次执行有时限的纯 Node 模拟，断言可见性与意图结果，并要求确定性自然退出。 |

`pnpm test:source` 执行当前平台完整快速源码车道；`pnpm test:integration` 执行重型无密钥源码车道；`pnpm test:artifacts` 要求预先构建。`pnpm test` 保留原有完整源码 Vitest 发现范围。`pnpm check:runtime` 执行分开的测试车道、构建和编译冒烟；`pnpm check` 先汇总静态检查。这些本地命令均不代表远端审批。

## 文档质量门禁

| 脚本 | 命令 | 职责 |
|---|---|---|
| [`check-docs.ts`](check-docs.ts) | `pnpm check:docs` | 执行六种门禁并汇总失败。 |
| [`verify-translation-pairing.ts`](verify-translation-pairing.ts) | `pnpm run verify:translation-pairing` | 校验完整双语三件套、结构和分节哈希。 |
| [`verify-md-wrap.ts`](verify-md-wrap.ts) | `pnpm run verify:md-wrap` | 拒绝正文段落硬折行。 |
| [`verify-md-links.ts`](verify-md-links.ts) | `pnpm run verify:md-links` | 校验相对目标和标题锚点，包括未改动的入向引用。 |
| [`verify-doc-budgets.ts`](verify-doc-budgets.ts) | `pnpm run verify:doc-budgets` | 强制文档预算。 |
| [`verify-package-readme-summaries.ts`](verify-package-readme-summaries.ts) | `pnpm run verify:package-readme-summaries` | 强制英文 README 摘要上限。 |
| [`verify-doc-standard.ts`](verify-doc-standard.ts) | `pnpm run verify:doc-standard` | 校验目录／包 README 覆盖率和必需元数据／章节。 |

[doc-corpus.ts](doc-corpus.ts) 使用 Git 追踪与未被忽略的新增项目文档，排除被忽略的本地材料。[markdown-parser.ts](markdown-parser.ts) 和 [translation-pairing.ts](translation-pairing.ts) 共用解析与配对逻辑。当局部变化可以使未修改的调用方失效时，包图和文档链接检查有意保留全局范围。
