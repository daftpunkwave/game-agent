# Testing policy

English | [中文](testing.zh.md)

This document describes **game-agent**'s testing architecture, Vitest execution lanes, determinism rules, and change-scoped verification requirements. Detailed review checklists live in [verification-and-testing.md](../.agents/rules/testing/verification-and-testing.md).

## Test resolution and Vitest lanes

[`vitest.config.ts`](../vitest.config.ts) discovers all tests matching `packages/*/*/tests/**/*.{test,spec}.ts` and `apps/*/tests/**/*.{test,spec}.ts`. Workspace packages resolve through the `@game-agent/source` export condition directly to `src/`, so fast source tests run without a prior build. Integration that consumes generated Remote bindings requires generation/compilation and runs in the approved lane. Standard decorators are lowered via a pre-transform using TypeScript, and [`scripts/test-setup.ts`](../scripts/test-setup.ts) strips ambient proxy environment variables before modules load.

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
| Runtime code, dependencies, or scripts | `pnpm check:affected --base origin/main` during iteration; `--certify` adds the current-platform build, integration and artifact lanes; verify every platform selected by the plan before merging |
| Commit / PR metadata | `pnpm check:conventions` |

## Smoke verification

`pnpm check:smoke` loads compiled `lib/` exports, package commands and CLI help under plain Node. `pnpm check:final-smoke` runs a fixed one-hour CLI simulation twice and asserts deterministic output, intent acceptance, the visibility whitelist and natural exit. Neither accepts source-resolution overrides; missing built outputs fail. Main receives certified outputs without rebuilding and uses the final smoke for runtime changes; [GitHub configuration](../.github/WORKFLOWS.md) owns that workflow.

## End-to-end suites

The CI inventory in [scripts/check/source/suites.ts](../scripts/check/source/suites.ts) classifies every E2E as keyless source integration, compiled artifact or optional external certification; unclassified E2E files fail planning. `pnpm test:source` runs the fast source lane, `pnpm test:integration` the heavy keyless source lane, and `pnpm test:artifacts` the built-artifact lane. Selection is passed as config data rather than a long argument list. Mandatory integration/artifact cases cannot silently skip; optional MCP reference-server cases are identified separately. Source and artifact execution scrub model credentials. Fast source subprocesses and workers inherit only `--conditions=@game-agent/source`; approved integration and artifact lanes remove that global flag so their explicit source/built child launches retain their own contract, so a missing compiled entry cannot silently fall back to source.

[`vitest.e2e.config.ts`](../vitest.e2e.config.ts) remains an explicit on-demand environment-dependent run, not the normal CI entry. Run it after `pnpm build`:

```bash
pnpm exec vitest run --config vitest.e2e.config.ts [<file or directory> ...]
```

Each suite skips itself when its prerequisite is missing, so a plain run reports which suites ran:

| Suite needs | Examples | Provide |
|---|---|---|
| Nothing beyond the repository | `time-context`, `goal`, `timeline` process restart, JSONL and SQLite two-process ownership, the `mcp-client` fixture servers, scripted `auto-review` | — |
| Compiled `lib/` output | `*.built.e2e.ts`, `built-*.e2e.ts`, `ptc-runtime-node`, `subprocess-local` runner, the migration verifier | `pnpm build` first |
| A real model | `agent-instructions`, `request-cache`, `fs-tools`, `spawn-in-process`, `workflow-ptc.e2e.ts` | `MODEL_API_KEY` and `MODEL_BASE_URL` in the environment or a gitignored root `.env`; the suites use the model id `example-flash` |
| Linux sandbox backends | `sandbox-local` and `bash-sandbox` bubblewrap and Landlock suites | Linux with `bwrap`, or the Landlock launcher; `packed-install` also needs the `native/system` packages, which this repository does not ship |
| Windows ACL runner | `pwsh-sandbox` ACL confinement | Windows with PowerShell 7, as a standard user |
| External programs | the `mcp-client` reference-server suites; the packaged PTC carrier | `GAME_AGENT_MCP_REFERENCE_BIN` (see the file header); `GAME_AGENT_PACKAGED_RUNTIME` |

Without a model credential, the config points `MODEL_BASE_URL` at an unroutable local address, because keyless suites boot profiles that configure the Messages adapter but answer from scripted models. `GAME_AGENT_AUTO_REVIEW_CERTIFICATION=1` switches `auto-review` to the real reviewer model. Real model calls get a 120-second deadline and two retries; `GAME_AGENT_E2E_MAX_WORKERS` (default 4) bounds parallel files. On a loaded developer machine, profile-booting suites can exceed their 30-second process deadline from source; `GAME_AGENT_EXAMPLE_MODE=lib` boots them from compiled output instead.
