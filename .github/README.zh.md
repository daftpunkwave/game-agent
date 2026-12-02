# GitHub 自动化配置（`.github/`）

[English](README.md) | 中文

本目录存放仓库的 CI（持续集成）工作流、Pull Request 与 Issue 模板，以及依赖许可评审配置。

## 工作流

| 文件 | 必需检查项 | 触发时机 | 用途 |
|---|---|---|---|
| [`workflows/check.yml`](workflows/check.yml) | `check (ubuntu-latest)` | Pull Request 在 Linux 上运行；推送到 `main` 与手动 `workflow_dispatch` 在 Linux 与 Windows 上运行 | 在 Linux 上运行 `pnpm check`，在 Windows 上运行 `pnpm check:runtime`；`check (windows-latest)` 不是必需检查项 |
| [`workflows/pull-request.yml`](workflows/pull-request.yml) | `conventions` | Pull Request 创建、编辑、重新打开与同步 | 通过 `scripts/check-conventions.ts` 校验标题、描述与非合并提交的 Conventional Commits 及英文规范 |
| [`workflows/repo-hygiene.yml`](workflows/repo-hygiene.yml) | `hygiene` | Pull Request 与手动 `workflow_dispatch` | 使用 `git diff --check` 检查空白符与冲突标记，并拒绝提交追踪的 `.env` 文件 |
| [`workflows/dependencies.yml`](workflows/dependencies.yml) | `dependency-review` | Pull Request | 依据 [`dependency-review-config.yml`](dependency-review-config.yml) 校验漏洞等级与许可白名单 |

### Codacy 覆盖率

推送到 `main` 时，Linux 作业通过 Vitest 生成 `coverage/lcov.info` 并上传到 Codacy。首次上传前，将 Codacy 仓库 API token 保存为 GitHub Actions 仓库密钥 `CODACY_PROJECT_TOKEN`。参见 [Codacy 的 token 配置说明](https://docs.codacy.com/codacy-api/api-tokens/#generating-and-revoking-repository-api-tokens)。

运行 `pnpm test --coverage` 可在本地生成报告。Codacy 仪表板反映 `main` 上的 Linux 测试覆盖率。

在 Bash（Windows 上使用 Git Bash）中运行 `pnpm test:codacy-coverage`，可验证 Vitest 覆盖率开关、LCOV 源码路径和上传错误处理。测试使用临时报告目录和离线下载替身。

Codacy 静态分析覆盖应用和包的 `src/` 目录中的手写源码。静态分析排除项在 [`.codacy.yml`](../.codacy.yml) 中维护。LCOV 报告包含哪些源码，由 [`vitest.config.ts`](../vitest.config.ts) 中的 Vitest 配置决定。

## 模板与策略

- [`PULL_REQUEST_TEMPLATE/pull_request_template.md`](PULL_REQUEST_TEMPLATE/pull_request_template.md)：官方 Pull Request 检查清单与正文模板。
- [`ISSUE_TEMPLATE/general-issue.md`](ISSUE_TEMPLATE/general-issue.md)：标准 Issue 报告模板。
- [`dependency-review-config.yml`](dependency-review-config.yml)：运行时与 PR 依赖许可白名单真源，并与 `pnpm check:notices` 共用。
