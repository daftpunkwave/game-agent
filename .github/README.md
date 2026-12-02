# GitHub Configuration (`.github/`)

English | [中文](README.zh.md)

This directory contains repository CI workflows, pull request and issue templates, and dependency-review license rules.

## Workflows

| File | Required check | Runs when | Purpose |
|---|---|---|---|
| [`workflows/check.yml`](workflows/check.yml) | `check (ubuntu-latest)` | Pull requests on Linux; pushes to `main` and manual `workflow_dispatch` on Linux and Windows | Runs `pnpm check` on Linux and `pnpm check:runtime` on Windows; `check (windows-latest)` is not required |
| [`workflows/pull-request.yml`](workflows/pull-request.yml) | `conventions` | Pull request opened, edited, reopened, synchronized | Validates Conventional Commits and English-only title, description, and non-merge commits via `scripts/check-conventions.ts` |
| [`workflows/repo-hygiene.yml`](workflows/repo-hygiene.yml) | `hygiene` | Pull requests and manual `workflow_dispatch` | Checks whitespace/conflict markers with `git diff --check` and rejects tracked `.env` files |
| [`workflows/dependencies.yml`](workflows/dependencies.yml) | `dependency-review` | Pull requests | Enforces vulnerability severity limits and allowed licenses from [`dependency-review-config.yml`](dependency-review-config.yml) |

### Codacy coverage

On pushes to `main`, the Linux job generates `coverage/lcov.info` from the Vitest run and uploads it to Codacy. Before the first upload, save a Codacy repository API token as the GitHub Actions repository secret `CODACY_PROJECT_TOKEN`. See [Codacy's token setup](https://docs.codacy.com/codacy-api/api-tokens/#generating-and-revoking-repository-api-tokens).

Run `pnpm test --coverage` to generate the report locally. The Codacy dashboard reflects the Linux test run on `main`.

Run `pnpm test:codacy-coverage` from Bash (Git Bash on Windows) to verify the Vitest coverage switch, LCOV source paths, and uploader error handling. The tests use a temporary report directory and an offline download stub.

Codacy's static analysis covers handwritten code under the app and package `src/` directories. Maintain the static analysis exclusions in [`.codacy.yml`](../.codacy.yml). Vitest defines which sources appear in the LCOV report in [`vitest.config.ts`](../vitest.config.ts).

## Templates and policies

- [`PULL_REQUEST_TEMPLATE/pull_request_template.md`](PULL_REQUEST_TEMPLATE/pull_request_template.md): official pull request checklist and structure.
- [`ISSUE_TEMPLATE/general-issue.md`](ISSUE_TEMPLATE/general-issue.md): standard issue report template.
- [`dependency-review-config.yml`](dependency-review-config.yml): single source of truth for allowed runtime and PR dependency licenses, shared with `pnpm check:notices`.
