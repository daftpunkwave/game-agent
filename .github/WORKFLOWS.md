# GitHub Configuration (`.github/`)

English | [中文](WORKFLOWS.zh.md)

This directory owns CI triggers, native certification approval, result reuse, and the required-check contract. Checker commands and file responsibilities live in [scripts/README.md](../scripts/README.md).

## Workflows

| File | Checks | Trigger and responsibility |
|---|---|---|
| [`workflows/check.yml`](workflows/check.yml) | `plan`, `static`, `source (linux)`, `approve-certification`, `verify (linux)`, `verify (windows)`, `certification`, `check (ubuntu-latest)` | PR open, reopen, new commits, and review readiness: affected fast checks, followed by approved platform certification. Manual runs use the full scope. |
| [`workflows/pull-request.yml`](workflows/pull-request.yml) | `conventions` | PR opened, edited, reopened, synchronized: commit and PR language/convention policy. |
| [`workflows/repo-hygiene.yml`](workflows/repo-hygiene.yml) | `hygiene` | PR updates and manual runs: whitespace, conflict markers, and tracked credential files. |
| [`workflows/dependencies.yml`](workflows/dependencies.yml) | `dependency-review` | PR updates: added dependency vulnerabilities and licenses. |
| [`workflows/main-check.yml`](workflows/main-check.yml) | `receipt`, `final-smoke` | Main pushes: receive matching successful PR proof and run a short compiled simulation when runtime inputs changed, without repeating full verification. |

### Required gates and execution order

The existing required names remain `hygiene`, `conventions`, `dependency-review`, and `check (ubuntu-latest)`. The latter is a result aggregator, not a second execution: it waits for `plan`, `static`, `source (linux)`, and `certification`. Certification is therefore blocking even before the repository owner adds `certification` as another explicit required context. No ruleset change is needed to preserve protection. The branch must remain up to date with main and merge through squash.

Static failures stop source execution; fast-check failures stop certification. Compiler-matrix, loader/HMR, shell/terminal, subprocess and PTC-runtime suites are classified as heavy source integration rather than fast push feedback. Each selected platform has one `verify` job sharing one installation and build across compiled smoke, source integration, and artifact E2E steps. Windows fast-source checks run before `lib/` is created, just like Linux, so automatic source/built launch selection cannot contaminate a source oracle. Fast-source lanes stop on the first failure before starting more expensive work. The matrix contains only applicable platforms. Browser TSX specs are discovered with their DOM setup and run in integration when generated bindings are prerequisites; compiled receipts also include app `dist/` output. Pure documentation changes have no runtime certification; a skipped mandatory suite is never treated as proof. New pushes cancel superseded PR runs. Main runs use commit-specific concurrency and are not cancelled. Re-run all workflow jobs when retrying the same commit: artifacts are replaced by the current attempt, and mixed current-run attempts cannot satisfy certification. Gzip output archives are uploaded without redundant ZIP compression. All required workflow contexts refresh when a draft becomes ready for review; ordinary title/body edits still rerun conventions only.

### Native approval

Before using certification, create the `ci-heavy` environment in repository Settings, configure Required reviewers, and allow only the intended maintainers to approve. If a maintainer must approve their own pushes, leave Prevent self-review disabled. Do not store application or model secrets in this environment. The plan job checks that reviewers actually exist; an automatically created unprotected environment fails that preflight.

The `approve-certification` job references `ci-heavy` without creating a deployment record. After fast checks pass, open the workflow run and use Review deployments, then Approve and deploy. The approval releases the current immutable run, not future pushes. Approved jobs still must pass their tests; approval never implies permission to merge. Environment reviewer availability for private repositories depends on the GitHub plan.

### Input-matched reuse and main intake

The plan uses the whole PR delta, including deleted and renamed inputs, and the base plus current package graphs. Successful receipts bind the exact policy, runtime assets, suite scope, platform, and compiled archive digest. Repository scripts execute installed Git, tar and GitHub CLI tools through canonical absolute paths; relative PATH entries, checkout tools, dependencies and their symlink targets cannot shadow those tools. Reuse is limited to the same PR and completed successful runs whose API job conclusions cover the required lanes. Failed, cancelled, missing, expired, or mismatched proof is not reused. Source and test input changes invalidate reuse; documentation-only follow-ups can retain matching runtime proof.

Main intake requires a successful PR run whose checked Git tree equals the squash result and whose runtime/policy inputs still match. Because the workflow API may omit closed PR associations, intake binds the merged PR's exact head SHA and branch to the run, and verifies its target repository, `main` base and squash commit through the PR API. It checks real job conclusions before restoring digest-verified outputs. No full build or test run repeats on main. `final-smoke` starts the compiled CLI, runs a fixed one-hour simulation twice, verifies visible fields and accepted intents, and requires deterministic output and natural exit. Missing or mismatched proof fails `receipt` and requires explicit repair verification; it does not silently launch an expensive fallback.

### Codacy coverage

Coverage is optional and never collected on each PR push. To refresh the main baseline, manually run `check` on main with `coverage` enabled and approve its full certification. Its `authorized-coverage-upload` job uploads that run's complete Linux report; normal main pushes neither collect nor publish coverage. Incremental, stale or PR-supplied reports are not published as full current coverage. Set the repository secret `CODACY_PROJECT_TOKEN` before uploading; only the protected-main uploader receives it.

Run `pnpm test --coverage` locally, or `pnpm test:codacy-coverage` to exercise the coverage flag and offline uploader guards. [.codacy.yml](../.codacy.yml) owns static-analysis exclusions; [vitest.config.ts](../vitest.config.ts) owns LCOV source scope.

## Templates and policies

- [`PULL_REQUEST_TEMPLATE/pull_request_template.md`](PULL_REQUEST_TEMPLATE/pull_request_template.md): official PR structure and self-review checklist.
- [`ISSUE_TEMPLATE/general-issue.md`](ISSUE_TEMPLATE/general-issue.md): standard issue report.
- [`dependency-review-config.yml`](dependency-review-config.yml): license allow list shared by dependency review and notices.
