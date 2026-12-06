# Contributing to game-agent

English | [中文](CONTRIBUTING.zh.md)

Thank you for your interest in contributing to **game-agent**! All contributions—code, documentation, bug reports, feature proposals, and reviews—follow the repository engineering standards defined in [AGENTS.md](AGENTS.md) and [.agents/rules/](.agents/rules/README.md).

## 1. Language Policy

- Source code, identifiers, comments, file headers, default prompts, commit messages, pull request titles and descriptions, issues, and agent instructions (`AGENTS.md`, `.agents/rules/`, `.agents/skills/`, `docs/AGENTS.md`, `packages/AGENTS.md`) are **English-only** (except explicit `locale/` bundles).
- Human-facing documentation (`README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `docs/`, `packages/**/README.md`, `apps/**/README.md`, `examples/**/README.md`, `scripts/README.md`, `.github/WORKFLOWS.md`, `.agents/README.md`) is maintained in aligned English and Simplified Chinese pairs under [docs/i18n/README.md](docs/i18n/README.md).

## 2. Technology Stack

- **Language**: TypeScript (strict mode)
- **Runtime**: Node.js `^24.22.3 || >=26.13.1` (`pnpm install` refuses other versions)
- **Package Manager**: `pnpm`

## 3. Getting Started

1. Fork the repository and clone your fork locally.
2. Create a dedicated task branch from the latest `main`:
   ```sh
   git checkout -b <type>/<kebab-case-description>
   ```
   Examples: `feat/bt-scheduler`, `fix/intent-ledger-timeout`, `docs/protocol-adapter`.
3. Never commit or push directly to `main`.
4. Install dependencies and run the full gate before opening a pull request:
   ```sh
   pnpm install
   pnpm check
   ```
   `pnpm check` first runs the static checks (`pnpm check:static`: the package boundary and project reference check, the file header check, the third-party notices check, and the documentation check `pnpm check:docs`), then the runtime checks (`pnpm check:runtime`: the build, which type-checks everything, tests, and the smoke check of the compiled output). After adding a package or changing workspace dependencies, run `pnpm sync:projects` to regenerate the `tsconfig.json` files. `pnpm check:conventions` checks the commit messages on your branch against `origin/main`. See [docs/architecture.md](docs/architecture.md) and [docs/development.md](docs/development.md) for how the packages and gates fit together.
5. A pull request can merge only when its branch is up to date with `main` and the required checks pass: `hygiene`, `check (ubuntu-latest)`, `conventions` (title, description, and commits), and `dependency-review`. A pull request that changes only documentation skips the build and tests. Windows runs `check` after the merge, on `main`; when it fails there, fix it in a follow-up pull request. See [Quality Gates](.agents/rules/review/gates-and-triage.md#1-repository-defined-gates).

## 4. Commit Conventions

Commits must follow **Conventional Commits** in English:

```text
<type>(<scope>): <imperative description>
```

Allowed types: `feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `style`, `build`, `ci`, `chore`, `revert`. See [.agents/rules/git/commit-standards.md](.agents/rules/git/commit-standards.md) for full details.

## 5. Pull Request Workflow

1. Read and follow [.github/PULL_REQUEST_TEMPLATE/pull_request_template.md](.github/PULL_REQUEST_TEMPLATE/pull_request_template.md).
2. Keep changes minimal, decoupled, and self-contained—focus the PR description on **What**, **Why**, **Verification**, and **Compatibility / Breaking Changes**.
3. Run all applicable local checks before pushing (see [.agents/rules/testing/verification-and-testing.md](.agents/rules/testing/verification-and-testing.md)).
4. Address all CI failures and review threads cleanly; `main` accepts **squash merges** only.

## 6. Reporting Issues

1. Use [.github/ISSUE_TEMPLATE/general-issue.md](.github/ISSUE_TEMPLATE/general-issue.md).
2. Provide objective evidence (commit SHA, reproduction steps, logs, or specification references) and clearly distinguish verified facts from hypotheses.
3. For security vulnerabilities, do **not** open a public issue—follow [SECURITY.md](SECURITY.md).
