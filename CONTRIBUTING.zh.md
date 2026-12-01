# 参与 game-agent 贡献

[English](CONTRIBUTING.md) | 中文

感谢你对 **game-agent** 的关注！所有贡献——代码、文档、缺陷报告、特性建议与评审——均需遵循 [AGENTS.md](AGENTS.md) 与 [.agents/rules/](.agents/rules/README.md) 中定义的仓库工程规范。

## 1. 语言规范

- 源代码、标识符、代码注释、文件头声明、默认提示词、提交信息、PR（Pull Request）标题与描述、Issue 以及 agent（智能体）执行指令（`AGENTS.md`、`.agents/rules/`、`.agents/skills/`、`docs/AGENTS.md`、`packages/AGENTS.md`）严格保持**仅英文**（显式声明的 `locale/` 资源包除外）。
- 面向人类读者的文档（`README.md`、`CONTRIBUTING.md`、`SECURITY.md`、`docs/`、`packages/**/README.md`、`apps/**/README.md`、`examples/**/README.md`、`scripts/README.md`、`.github/README.md`、`.agents/README.md`）依据 [docs/i18n/README.zh.md](docs/i18n/README.zh.md) 以英文与简体中文一一配对维护。

## 2. 技术栈

- **开发语言**：TypeScript（严格模式）
- **运行时**：Node.js `^24.22.3 || >=26.13.1`（`pnpm install` 会拒绝其他版本）
- **包管理器**：`pnpm`

## 3. 开始开发

1. Fork 本仓库并将你的 Fork 克隆到本地。
2. 基于最新的 `main` 创建专用任务分支：
   ```sh
   git checkout -b <type>/<kebab-case-description>
   ```
   示例：`feat/bt-scheduler`、`fix/intent-ledger-timeout`、`docs/protocol-adapter`。
3. 严禁直接向 `main` 提交或推送。
4. 发起 Pull Request 前安装依赖并运行完整门禁检查：
   ```sh
   pnpm install
   pnpm check
   ```
   `pnpm check` 先执行静态检查（`pnpm check:static`：包边界与项目引用校验、文件头校验、第三方许可声明校验与文档门禁校验 `pnpm check:docs`），再执行全量构建（含类型检查）、单元测试以及编译产物的冒烟测试（smoke test）（`pnpm check:runtime`）。新增包或调整工作区依赖后，请运行 `pnpm sync:projects` 重新生成 `tsconfig.json` 文件。`pnpm check:conventions` 会校验当前分支相对 `origin/main` 的提交信息格式。包间协作关系与门禁细节请参见 [docs/architecture.zh.md](docs/architecture.zh.md) 与 [docs/development.zh.md](docs/development.zh.md)。
5. 仅当分支与 `main` 保持最新同步且所有必需检查通过时才允许合并：`hygiene`、`check (ubuntu-latest)`、`conventions`（标题、描述与提交）以及 `dependency-review`。仅修改文档的 Pull Request 会跳过构建与测试。Windows 在合并后于 `main` 上运行 `check`；若在 `main` 上失败，请通过后续 Pull Request 修复。详见[质量门禁](.agents/rules/review/gates-and-triage.md#1-repository-defined-gates)。

## 4. 提交规范

所有提交信息必须遵循英文 **Conventional Commits** 格式：

```text
<type>(<scope>): <imperative description>
```

允许的类型：`feat`、`fix`、`docs`、`refactor`、`perf`、`test`、`style`、`build`、`ci`、`chore`、`revert`。完整细节请参见 [.agents/rules/git/commit-standards.md](.agents/rules/git/commit-standards.md)。

## 5. Pull Request 工作流

1. 阅读并遵循 [.github/PULL_REQUEST_TEMPLATE/pull_request_template.md](.github/PULL_REQUEST_TEMPLATE/pull_request_template.md)。
2. 保持改动最小化、解耦且可独立阅读——在 PR 描述中聚焦 **What**、**Why**、**Verification** 与 **Compatibility / Breaking Changes**。
3. 推送前运行对应变更范围的本地检查（参见 [.agents/rules/testing/verification-and-testing.md](.agents/rules/testing/verification-and-testing.md)）。
4. 妥善处理所有 CI 失败与评审意见；`main` 仅接受 **squash merge** 合并方式。

## 6. 报告问题

1. 使用 [.github/ISSUE_TEMPLATE/general-issue.md](.github/ISSUE_TEMPLATE/general-issue.md)。
2. 提供客观证据（提交 SHA、复现步骤、日志或规范引用），并清晰区分已验证事实与推测假设。
3. 如涉及安全漏洞，请**勿**创建公开 Issue——请按照 [SECURITY.zh.md](SECURITY.zh.md) 流程上报。
