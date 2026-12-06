# Repository Scripts & Gates (`scripts/`)

English | [中文](README.zh.md)

This directory contains build generators and verification entry points. Implementations under `check/` separate change planning, static policies, source tests, artifacts, and CI proof. Existing root script paths remain compatible. [GitHub configuration](../.github/WORKFLOWS.md) owns triggers and approvals.

## Build and workspace gates

| Script | Command | Responsibility |
|---|---|---|
| [`generate-typert.ts`](generate-typert.ts) | `pnpm generate:typert` | Generate reflection and Remote bindings before TypeScript compilation. |
| [`sync-projects.ts`](sync-projects.ts) | `pnpm sync:projects`, `pnpm check:projects` | Regenerate or check package references and Host/Client compiler faces. |
| [`check-boundaries.ts`](check-boundaries.ts) | `pnpm check:boundaries` | Enforce declared dependencies, public entries, cycles, layer rules, cognition I/O and compiler-face isolation. |
| [`check-headers.ts`](check-headers.ts) | `pnpm check:headers` | Validate file headers and reject leftover debug statements and task markers. |
| [`check-notices.ts`](check-notices.ts) | `pnpm check:notices` | Match runtime dependencies and SPDX license expressions to notices and the approved policy. |
| [`check-smoke.ts`](check-smoke.ts) | `pnpm check:smoke` | Load compiled exports and run package commands and CLI help without source resolution. |
| [`check-conventions.ts`](check-conventions.ts) | `pnpm check:conventions` | Validate commit and PR metadata conventions. |

## Change planning and execution

| Implementation | Command or caller | Responsibility |
|---|---|---|
| [`check/plan/plan.ts`](check/plan/plan.ts) | `pnpm check:plan --base origin/main` | Explain changed files, affected packages, selected suites/platforms, omitted prerequisites and input fingerprints. |
| [`check/plan/impact.ts`](check/plan/impact.ts) | Plan | Follow base and current dependency graphs, including test dependencies and relative cross-package imports. |
| [`check/static/run.ts`](check/static/run.ts) | `pnpm check:static` | Aggregate independent static gate failures and durations without building. |
| [`check/source/run.ts`](check/source/run.ts) | CI and lane commands | Run only selected suites; persist reports and reject empty or skipped mandatory integration/artifact results. |
| [`check/source/suites.ts`](check/source/suites.ts) | Plan and runner | Explicitly classify source, keyless integration, compiled artifacts and external prerequisites. |
| [`check/ci/affected.ts`](check/ci/affected.ts) | `pnpm check:affected --base origin/main` | Run applicable static and fast-source checks; `--certify` additionally runs the current platform's heavy lanes. |
| [`check/ci/tooling.ts`](check/ci/tooling.ts) | `pnpm check:tooling` | Run the checker/plan/proof node:test regression suite. |
| [`check/ci/receipt.ts`](check/ci/receipt.ts) | Certification | Bind platform results to inputs and output bytes; reject absent or stale required receipts. |
| [`check/ci/reuse.ts`](check/ci/reuse.ts) | PR planning | Accept only matching successful same-PR runs whose API job conclusions cover the required scope. |
| [`check/ci/intake.ts`](check/ci/intake.ts) | Main receipt | Check squash-tree parity and successful provenance before restoring compiled outputs. |
| [`check/artifacts/final-smoke.ts`](check/artifacts/final-smoke.ts) | `pnpm check:final-smoke` | Execute a bounded plain-Node simulation twice, assert visibility and intent results, and require deterministic natural exit. |

`pnpm test:source` runs the full current-platform fast-source lane; `pnpm test:integration` runs the heavy keyless source lane; `pnpm test:artifacts` requires a prior build. `pnpm test` retains the complete original source Vitest discovery. `pnpm check:runtime` runs the separated lanes with build and compiled smoke; `pnpm check` first aggregates static checks. None of these local commands grants remote approval.

## Documentation gates

| Script | Command | Responsibility |
|---|---|---|
| [`check-docs.ts`](check-docs.ts) | `pnpm check:docs` | Run all six gates and aggregate failures. |
| [`verify-translation-pairing.ts`](verify-translation-pairing.ts) | `pnpm run verify:translation-pairing` | Validate complete bilingual triplets, structure and section hashes. |
| [`verify-md-wrap.ts`](verify-md-wrap.ts) | `pnpm run verify:md-wrap` | Reject hard-wrapped prose paragraphs. |
| [`verify-md-links.ts`](verify-md-links.ts) | `pnpm run verify:md-links` | Validate relative targets and heading anchors, including unchanged incoming references. |
| [`verify-doc-budgets.ts`](verify-doc-budgets.ts) | `pnpm run verify:doc-budgets` | Enforce declared document budgets. |
| [`verify-package-readme-summaries.ts`](verify-package-readme-summaries.ts) | `pnpm run verify:package-readme-summaries` | Enforce English README summary ceilings. |
| [`verify-doc-standard.ts`](verify-doc-standard.ts) | `pnpm run verify:doc-standard` | Validate directory/package README coverage and required metadata/sections. |

[doc-corpus.ts](doc-corpus.ts) uses Git-tracked and non-ignored new project documents, excluding ignored local materials. [markdown-parser.ts](markdown-parser.ts) and [translation-pairing.ts](translation-pairing.ts) share parsing and pairing logic. Graph and document-link checks deliberately retain global scope when local changes can invalidate unchanged consumers.
