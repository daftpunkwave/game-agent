# GitHub Configuration (`.github/`)

English | [中文](README.zh.md)

This directory contains repository CI workflows, pull request and issue templates, and dependency-review license rules.

## Workflows

| File | Required check | Runs when | Purpose |
|---|---|---|---|
| [`workflows/check.yml`](workflows/check.yml) | `check (ubuntu-latest)` | Pull requests (Linux only), pushes to `main` and manual `workflow_dispatch` (Linux and Windows) | Runs `pnpm check` on Linux (only `pnpm check:static` when a pull request changes only documentation) and `pnpm check:runtime` on Windows, whose `check (windows-latest)` is not required |
| [`workflows/pull-request.yml`](workflows/pull-request.yml) | `conventions` | Pull request opened, edited, reopened, synchronized | Validates Conventional Commits and English-only title, description, and non-merge commits via `scripts/check-conventions.ts` |
| [`workflows/repo-hygiene.yml`](workflows/repo-hygiene.yml) | `hygiene` | Pull requests and manual `workflow_dispatch` | Checks whitespace/conflict markers with `git diff --check` and rejects tracked `.env` files |
| [`workflows/dependencies.yml`](workflows/dependencies.yml) | `dependency-review` | Pull requests | Enforces vulnerability severity limits and allowed licenses from [`dependency-review-config.yml`](dependency-review-config.yml) |

## Templates and policies

- [`PULL_REQUEST_TEMPLATE/pull_request_template.md`](PULL_REQUEST_TEMPLATE/pull_request_template.md): official pull request checklist and structure.
- [`ISSUE_TEMPLATE/general-issue.md`](ISSUE_TEMPLATE/general-issue.md): standard issue report template.
- [`dependency-review-config.yml`](dependency-review-config.yml): single source of truth for allowed runtime and PR dependency licenses, shared with `pnpm check:notices`.
