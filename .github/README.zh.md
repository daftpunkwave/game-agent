# GitHub 自动化配置（`.github/`）

[English](README.md) | 中文

本目录存放仓库的 CI（持续集成）工作流、Pull Request 与 Issue 模板，以及依赖许可评审配置。

## 工作流

| 文件 | 必需检查项 | 触发时机 | 用途 |
|---|---|---|---|
| [`workflows/check.yml`](workflows/check.yml) | `check (ubuntu-latest)` | Pull Request（仅 Linux）、推送到 `main` 与手动 `workflow_dispatch`（Linux 与 Windows） | 在 Linux 上运行 `pnpm check`（Pull Request 仅修改文档时只运行 `pnpm check:static`），在 Windows 上运行 `pnpm check:runtime`，其 `check (windows-latest)` 不是必需检查 |
| [`workflows/pull-request.yml`](workflows/pull-request.yml) | `conventions` | Pull Request 创建、编辑、重新打开与同步 | 通过 `scripts/check-conventions.ts` 校验标题、描述与非合并提交的 Conventional Commits 及英文规范 |
| [`workflows/repo-hygiene.yml`](workflows/repo-hygiene.yml) | `hygiene` | Pull Request 与手动 `workflow_dispatch` | 使用 `git diff --check` 检查空白符与冲突标记，并拒绝提交追踪的 `.env` 文件 |
| [`workflows/dependencies.yml`](workflows/dependencies.yml) | `dependency-review` | Pull Request | 依据 [`dependency-review-config.yml`](dependency-review-config.yml) 校验漏洞等级与许可白名单 |

## 模板与策略

- [`PULL_REQUEST_TEMPLATE/pull_request_template.md`](PULL_REQUEST_TEMPLATE/pull_request_template.md)：官方 Pull Request 检查清单与正文模板。
- [`ISSUE_TEMPLATE/general-issue.md`](ISSUE_TEMPLATE/general-issue.md)：标准 Issue 报告模板。
- [`dependency-review-config.yml`](dependency-review-config.yml)：运行时与 PR 依赖许可白名单真源，并与 `pnpm check:notices` 共用。
