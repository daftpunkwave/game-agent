# Runtime-Profile Calibration Matrix

## Summary

A single fixed checklist produces false positives on offline code and dangerous blind spots on high-concurrency servers. Before evaluating any of the twelve dimensions, classify each file, package, or module under review into its actual runtime posture and apply the calibrated rules below.

## 1. Classification Signals

Inspect `package.json`, `docs/architecture.md`, `packages/README.md`, and entry imports to assign one primary profile (mixed diffs assign profiles per package or file):

| Indicator in Target | Assigned Profile |
|---|---|
| Pure state/rule engine, BT evaluator, decision planner, simulation transport, offline CLI validation, pure `util/*`, repo `scripts/*`, or standalone local-only script/mod | **Profile A: Pure Local / Deterministic Core** |
| Kernel host scheduler (`GameAgentHost`, `AgentScheduler`), HTTP/HTTPS/WS/JSON-RPC server, auth/token gateway, `api/*` BFF controllers, `fleet`, `llm/*` HTTP clients, `mcp/*`, `transport-mcp`, or multi-user networked service | **Profile B: Server, Fleet & Networked Boundary** |
| Filesystem, shell, OS sandbox, child process, PTY terminal, PTC sandbox, SQLite/JSONL session persistence, local credential store, background jobs, or in-process subagent runner | **Profile C: Local Host OS, Process & Persistence** |
| Markdown docs, bilingual `*.zh.md`/`*.i18n.yaml` triplets, `bundle/*` (`game-agent.patch.yml`), `package.json`, `tsconfig*.json`, CI workflows | **Profile D: Docs, Bundles & Build Tooling** |

## 2. Profile A — Pure Local / Deterministic Core & Simulation

- **Canonical `game-agent` examples**: `packages/behavior/behavior-tree`, `packages/core/decision`, `packages/core/agent-runtime`, `packages/transport/transport-simulated`, `packages/util/*`, `apps/cli` local offline commands (`tree validate`, `simulate`), `scripts/*`.
- **Non-negotiable checks**:
  - **Determinism & DI**: Inject `Clock`, `Rng`, `IdGenerator`—never read `Date.now()`, `Math.random()`, `crypto.randomUUID()`, or `process.env` inside core rules/ticks/visibility logic.
  - **Cognition Isolation**: `behavior-tree`, `decision`, and `agent-runtime` must never import `node:fs`, `node:net`, `node:http`, `node:child_process`, or `ws` (`pnpm check:boundaries`).
  - **Protocol Invariants**: Fixed order in `IngressGateway.accept` (settle -> crop -> tag -> store) and `cropFields` (whitelist -> coarsen -> budget); immutable tree edits increment `version` cleanly.
  - **Simplicity**: Reject wrapper shells, premature async queues, or defensive branches for typed-impossible states.
- **Explicitly N/A (do not flag)**:
  - Horizontal cluster scaling, distributed rate limiters, HTTP security headers, cookie/CSRF defenses, network retry backoff, or connection pooling.
  - Micro-optimizing small bounded arrays (e.g., 10 BT sibling nodes) at the expense of readability.

## 3. Profile B — Server, Fleet & Networked Boundary

- **Canonical `game-agent` examples**: `packages/boot/app` (`GameAgentHost`, `AgentScheduler`), `packages/fleet/fleet`, `packages/host/*`, `packages/api/*`, `packages/client/*`, `packages/sdk/*`, `packages/llm/*`, `packages/mcp/*`, `packages/transport/transport-mcp`, `packages/protocol/*` gateways, `packages/telemetry/otel`.
- **Non-negotiable checks**:
  - **Concurrency & Turn Isolation**: `AgentScheduler` single-flight guarantees (never two concurrent steps for one agent), per-agent exponential fault backoff so one broken session never stalls thousands of others, and `wakeAt` scheduling rather than busy-polling.
  - **Memory & Hot-Path Scaling**: No unbounded session maps, trace arrays, or inbox buffers across thousands of concurrent sessions; no synchronous I/O (`readFileSync`, sync compression) inside request/tick loops; preserve `DecisionEngine` system prefix + sorted tool order to keep prompt prefix caching valid.
  - **Network Resilience & Idempotency**: Every external call (LLM HTTP, MCP streamable HTTP, WS, RPC) needs explicit timeouts, `AbortSignal` propagation, and bounded retry only when safe; `EgressGateway` and `IntentLedger` must check `honorsIdempotencyKey` and treat uncertain sends as `in-doubt`, never blindly resending resource-spending commands.
  - **Trust & Compiler-Face Boundaries**: Enforce `remote-access` method checks, launch-token/cookie auth (`host/authentication-token`), strict `UntrustedText` separation from system prompts, pre-crop field stripping, secret redaction across logs/UI/errors, and strict Host/Client compiler-face separation (`scripts/compiler-faces.ts`).
- **Explicitly N/A (do not flag)**:
  - Local-mod-only assumptions like `canPauseGameTime: true` on online multiplayer transports.

## 4. Profile C — Local Host OS, Process & Persistence

- **Canonical `game-agent` examples**: `packages/fs/*`, `packages/shell/*`, `packages/sandbox/*`, `packages/subprocess/*`, `packages/terminal/*`, `packages/ptc-runtime/*`, `packages/storage/*`, `packages/session/*`, `packages/session-query/*`, `packages/credentials/*`, `packages/jobs/*`, `packages/subagent/*`.
- **Non-negotiable checks**:
  - **Cross-Platform & OS Boundaries**: Windows and Linux compatibility (`win32-process` Job Objects and `sandbox-windows-acl` vs POSIX); never assume `/bin/bash`, POSIX signals, or `/` path separators unconditionally.
  - **Path, Env & Sandbox Confinement**: Normalize and verify workspace root containment against `..` traversal or symlink escapes (`fs-sandbox`, `frontend-static`); scrub sensitive env vars (`subprocess-local`, `shell-env`) before spawning child processes.
  - **Resource & Process Disposal**: Every spawned child process, PTY, file watcher, SQLite handle, and timer must register cleanup via `ctx.effect()` or `try/finally` so plugin unload/HMR/cancellation leaves zero orphan processes.
  - **Crash-Safe Persistence & Migrations**: Use `@game-agent/atomic-write` for critical JSON state (`fleet`, `storage-json`), keep `session-format-*` version migrations backward-safe, and bound large stdout/stderr via `output-retention` and `spill`.
- **Explicitly N/A (do not flag)**:
  - Distributed multi-node consensus when the package is explicitly a `*-local` backend behind a storage/fs seam.

## 5. Profile D — Docs, Bundles & Build Tooling

- **Canonical `game-agent` examples**: `docs/`, `README*.md`, `*.i18n.yaml`, `packages/bundle/*`, `package.json`, `tsconfig*.json`, `.github/*`.
- **Non-negotiable checks**:
  - **Source Truth**: Every exported symbol, `Context` key, config option, CLI flag, and script matches actual `package.json`, `src/`, and `apps/cli/src/`.
  - **Repository Doc Gates**: Bilingual pairing (`*.md` / `*.zh.md` / `*.i18n.yaml`), single physical line per prose paragraph (`verify-md-wrap`), working relative links/anchors (`verify-md-links`), wordcount budgets (`verify-doc-budgets`), and package README `## Summary` <= 100 words (`verify-package-readme-summaries`).
  - **Bundle & Workspace Config**: `game-agent.patch.yml` plugin names resolve to real declared dependencies (`check-boundaries`), `tsconfig` project references match (`pnpm sync:projects`), and `THIRD_PARTY_NOTICES.md` matches runtime deps (`pnpm sync:notices`).

## 6. Calibrating Non-Repository / Standalone Projects

When applying this skill to a standalone tool, prototype, or external project:

1. Ask or inspect entrypoints to determine **exposure** (local single-user CLI/desktop vs. LAN/internet server), **concurrency** (sequential single-run vs. multi-user/high-RPS), and **trust model** (trusted local files vs. untrusted user/model/network inputs).
2. Map directly to **Profile A** (offline single-user), **Profile B** (networked concurrent service), or **Profile C** (local OS/file/DB automation), and state the chosen profile explicitly at the top of the review so every finding's severity makes immediate sense.
