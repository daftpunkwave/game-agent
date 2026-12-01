# Testing policy

English | [中文](testing.zh.md)

This document describes **game-agent**'s testing architecture, Vitest execution lanes, determinism rules, and change-scoped verification requirements. Detailed review checklists live in [verification-and-testing.md](../.agents/rules/testing/verification-and-testing.md).

## Test resolution and Vitest lanes

[`vitest.config.ts`](../vitest.config.ts) discovers all tests matching `packages/*/*/tests/**/*.{test,spec}.ts` and `apps/*/tests/**/*.{test,spec}.ts`. Workspace packages resolve through the `@game-agent/source` export condition directly to `src/`, so unit and integration tests run without a prior build. Standard decorators are lowered via a pre-transform using TypeScript, and [`scripts/test-setup.ts`](../scripts/test-setup.ts) strips ambient proxy environment variables before modules load.

Vitest executes two forked-worker projects:

- **`default`**: runs all standard package and CLI suites in `forks` pool (avoiding Node.js 24 CJS lexer issues in worker threads).
- **`process-bound`**: runs suites that load modules through Node's VM API (`--experimental-vm-modules`), such as JSONL persistence, subprocess spawn/exit, `time-context`, `app-boot`, `workflow-ptc`, and `ptc-runtime-node` import suites.

Platform-specific exclusions keep OS-coupled tests in their own lanes: on Windows, POSIX shell/sandbox/subprocess suites and the 4,800-case linked-resolution matrix are skipped (and run on Linux CI), while on Linux CI, one real-PowerShell persistent shell suite runs on Windows instead. Elevated Windows CI runners also skip non-admin ACL denial suites that developer machines run locally.

## Determinism and injected ports

Core algorithms in `protocol`, `behavior`, `core`, `fleet`, and `boot` must never read ambient system time, `Math.random()`, `crypto.randomUUID()`, or `process.env` directly. Instead, inject ports from [`@game-agent/ports`](../packages/util/ports/README.md):

- **`ManualClock`** for advancing accelerated game hours cleanly without real sleeps.
- **`SeededRng`** (mulberry32) for deterministic jitter and rollout tests.
- **`SequentialIds`** for deterministic command, correlation, and audit ids.

## Test doubles and boundary fidelity

- Mock only external or non-deterministic boundaries (`TransportAdapter` stubs, `ScriptedModelAdapter`, `@game-agent/llm-mock-server`, `@game-agent/llm-replay`, `@game-agent/agent-loop-testkit`, `@game-agent/tool-testkit`). Keep downstream gateways, ledgers, inboxes, behavior tree validation, and kernel registries real.
- Exercise failure paths explicitly: rejected commands, mid-flight `in-doubt` sends, overdue intent reconciliation, exhausted quotas, prompt-injection flags on `UntrustedText`, three-stage visibility cropping (verifying `intel` or unlisted fields never survive), and kernel fiber disposal cleanup.

## Verification tiers

Match local commands to the changed surface:

| Change scope | Required local verification |
|---|---|
| Documentation only (`*.md`, `*.i18n.yaml`) | `pnpm check:docs` and `git diff --check` |
| Comments or file headers only | `pnpm build`, `pnpm check:boundaries`, `pnpm check:headers` |
| Runtime code, dependencies, or scripts | Targeted `vitest` runs during iteration, followed by full `pnpm check` after final edits |
| Commit / PR metadata | `pnpm check:conventions` |

## Smoke verification

`pnpm check:smoke` proves that compiled `lib/` artifacts actually load under Node.js (catching export mismatches or build omissions that source-resolved Vitest tests do not exercise) and runs `apps/cli/lib/main.js help`.
