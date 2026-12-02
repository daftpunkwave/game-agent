---
name: wave-review
description: >-
  Perform a profile-calibrated, twelve-dimensional code review on diffs, pull requests, branches, or target packages/files, or verify incoming review feedback. Calibrates rigor by runtime posture (pure local/deterministic core, server/cluster concurrency, local host OS/storage, or docs/tooling), applies two-stage spec-and-quality auditing, filters noise with confidence scoring, and pairs with repository verification gates.
---

# Profile-Calibrated Twelve-Dimensional Code Review

## Summary

This skill runs a structured, noise-filtered engineering review grounded in [AGENTS.md](../../../AGENTS.md), the [Twelve-Dimensional Coding and Review Criteria](../../rules/review/twelve-dimensional-criteria.md), and [Quality Gates & Review Triage Policy](../../rules/review/gates-and-triage.md). It adapts industry-proven review practices (explicit coverage ledgers, two-stage spec-vs-quality separation, runtime-profile calibration, 0–100 confidence filtering, and isolated subagent review when unbiased eyes help) to **game-agent**'s headless-client architecture and actual deployment shapes—so offline local utilities are never judged by distributed-server rules, and high-concurrency server/network boundaries never pass with local-script shortcuts.

## Table of Contents

- [Core Principles](#core-principles)
- [Review Modes](#review-modes)
- [Workflow](#workflow)
- [Receiving & Triaging External Review Feedback](#receiving--triaging-external-review-feedback)
- [Detailed References](#detailed-references)

## Core Principles

1. **Runtime-Profile Calibration First**: Classify each target unit's real operating environment before auditing. Do not demand distributed locks, HTTP auth, or network retry backoff on pure offline/deterministic code, and never overlook bounded memory, non-blocking async I/O, timeouts, `AbortSignal`, or trust boundaries on server, fleet, or networked code.
2. **Evidence Over Speculation**: Every finding must cite exact `file:line` locations and behavior directly observed in read files, type contracts, or executed commands (`Truthfulness -> Impact -> Contract -> Root Cause`). Never extrapolate behavior from filenames or unread snippets.
3. **Two-Stage Separation**: Evaluate **Stage 1 (Spec, Scope & Architecture Fit)** before **Stage 2 (Twelve-Dimensional Engineering Quality)** so out-of-scope rewrites and architectural boundary breaks are caught immediately.
4. **High Signal, Low Noise**: Score every candidate issue from `0–100` confidence. Report verified high-confidence findings (`>=80`), inspect deeper or mark uncertain ones (`50–79`) as questions, and drop speculative nits or tooling-owned formatting noise (`<50`).
5. **Unbiased Review for Substantial Self-Authored Changes**: When you wrote a multi-file or risky change yourself, prefer dispatching an isolated subagent (`research` or `self`) over the exact diff range (`BASE_SHA..HEAD_SHA`) rather than relying solely on self-review.

## Review Modes

- **Diff / Pre-Push Review**: Audit uncommitted changes (`git diff`), staged changes (`git diff --cached`), or a branch (`git merge-base origin/main HEAD..HEAD`).
- **Module / Architecture Audit**: Audit an existing package, subsystem, or standalone project directory against its real runtime profile.
- **Isolated Subagent Review**: Hand exact commit/file boundaries, spec intent, and target profile to a fresh subagent (template in [output-and-triage.md](references/output-and-triage.md)).
- **Receiving / PR Review Triage**: Evaluate incoming human/bot review comments and CI logs cleanly before modifying code.

## Workflow

Execute these six steps in sequence. Keep findings crisp, actionable, and strictly anchored in observed source code.

### Step 1: Establish Scope & Coverage Ledger

1. Identify the exact review boundary: changed files (`git status -sb`, `git diff --name-only`), commit range (`BASE_SHA..HEAD_SHA`), or requested paths.
2. Trace blast radius: inspect each changed file's `package.json` (declared dependencies and `exports`), surrounding callers/callees via search, and matching `tests/` files—never audit diff hunks in isolation.
3. Maintain an explicit **Coverage Ledger** tracking every file or module in scope as `Inspected`, `Context-Read`, or `Skipped (reason)` so no file is falsely claimed as reviewed.

### Step 2: Classify the Runtime & Deployment Profile

Assign each target file or package its own primary profile (split mixed diffs per package/file rather than forcing one profile across an entire multi-package PR) using [profile-calibration.md](references/profile-calibration.md):

- **Profile A — Pure Local / Deterministic Core & Simulation**: `behavior/behavior-tree`, `core/decision`, `core/agent-runtime`, `transport/transport-simulated`, offline CLI subcommands (`tree validate`, `simulate`), pure `util/*`, `scripts/*`, or standalone local-only scripts/mods. Emphasize determinism, boundary purity, invariants, and minimal code; mark distributed network concurrency, HTTP auth, and remote retry tuning `N/A`.
- **Profile B — Server, Fleet & Networked Boundary**: `boot/app` (`GameAgentHost`, `AgentScheduler`), `fleet`, `host/*`, `api/*`, `sdk/*`, `llm/*`, `mcp/*`, `transport/transport-mcp`, `protocol/*` gateways, or networked multi-user services. Enforce single-flight concurrency, bounded memory across thousands of sessions, non-blocking async I/O, per-agent fault isolation, timeouts/`AbortSignal`, idempotency/`in-doubt` safety, auth/visibility/prompt-injection boundaries, and prefix-cache stability.
- **Profile C — Local Host OS, Process & Persistence**: `fs/*`, `shell/*`, `sandbox/*`, `subprocess/*`, `terminal/*`, `ptc-runtime/*`, `storage/*`, `session/*`, `credentials/*`, `jobs/*`, `subagent/*`. Enforce OS sandbox/ACL parity (Win32 Job Objects & ACL vs POSIX), path confinement, scrubbed child environments, atomic writes, migration safety, and `ctx.effect()` handle/PTY cleanup.
- **Profile D — Docs, Bundles & Build Config**: `docs/`, `README*.md`, `*.i18n.yaml`, `bundle/*`, `package.json`, `tsconfig*.json`. Enforce source-verified claims, bilingual alignment, single-line prose wrapping, valid links/anchors, wordcount budgets, and `sync:projects`/`sync:notices`.

### Step 3: Stage 1 — Spec, Scope & Architecture Fit

1. **Intent & Minimalism**: Does the change fulfill the stated requirement or defect fix cleanly without unrequested refactoring, speculative features, or duplicated logic?
2. **Ideal Architecture Invariants** *(for `game-agent` runtime/protocol changes)*:
   - Single ingress (`IngressGateway`: settle -> crop -> tag -> store) and single egress (`EgressGateway`: validate -> quota -> record -> jitter -> send).
   - Visibility cropping runs whitelist -> coarsen -> budget before blackboard, conditions, or model context ever see state.
   - `TransportAdapter` capabilities (`honorsIdempotencyKey`, `deliversEvents`, `canPauseGameTime`) are honored—resource-spending commands never retry blindly and mid-flight errors enter `in-doubt`.
   - Kernel capabilities compose via `@game-agent/kernel`, registering listeners/timers/resources in `ctx.effect()` or `ctx.on()`, using `ctx.get()` for optional services.
   - Dependencies respect the unidirectional DAG and Host/Client compiler-face separation (`scripts/compiler-faces.ts`), and `COGNITION_PACKAGES` (`behavior-tree`, `decision`, `agent-runtime`) contain zero Node file/process/network I/O.

### Step 4: Stage 2 — Twelve-Dimensional Audit (Profile-Calibrated)

Audit every applicable dimension in [twelve-dimensional-criteria.md](../../rules/review/twelve-dimensional-criteria.md) using the concrete inspection patterns and false-positive guards in [dimension-audit-guide.md](references/dimension-audit-guide.md):

1. **Zero-Tolerance Red Lines (`[BLOCKER]`)**: Confirmed logic/state/concurrency bugs or resource leaks; trust-boundary or visibility leaks, prompt-injection interpolation, path traversal, auth bypass; committed secrets or credential leakage; contract violations blocked by CI (`node:*` in cognition packages, cycle/deep imports, Host/Client face crossings, blind spend retries, or hand-written production source files exceeding **3,000 lines**).
2. **Architectural, Resilience & Quality Risks (`[IMPORTANT]`)**: Core-to-adapter coupling, missing timeouts/`AbortSignal` or blocking I/O in Profile B/C, unbounded memory growth or prefix-cache churn in Profile B, swallowed exceptions (`catch {}`), duplicated non-trivial logic, bloated files > ~1,000 lines lacking cohesion/utility justification, weak `toBeDefined`-only tests or private-internal mocking, missing file headers per `scripts/check-headers.ts`, or non-English identifiers/comments.
3. **High-Value Polish (`[SUGGESTION]`)**: Local clarity improvements or helper extractions with clear payoff—omit trivial formatting preferences already enforced by tools.

### Step 5: False-Positive Elimination & Confidence Scoring

Run every candidate finding through the four-step filter (`Truthfulness -> Real Impact -> Expected Contract -> Root Cause`) and assign a `0–100` confidence score using [output-and-triage.md](references/output-and-triage.md):

- **80–100 (Verified)**: Proven directly in inspected code/types/tests/gate logs -> include in final report.
- **50–79 (Uncertain)**: Plausible risk whose trigger depends on unread callers or runtime configuration -> inspect callers first; if still unresolved, report separately as `[QUESTION]` rather than asserting a bug.
- **<50 or Profile-N/A**: Speculative, impossible under TypeScript/runtime contracts, or inapplicable to the target's Runtime Profile -> discard silently.

### Step 6: Verification Gates & Structured Output

1. Run change-scoped checks matching [verification-and-testing.md](../../rules/testing/verification-and-testing.md) (`pnpm check:docs` for docs-only edits, `pnpm check:static` for boundaries/headers/notices/docs without runtime changes, targeted `vitest` + `pnpm check` for runtime changes) or inspect verified CI/test output if operating in read-only audit mode.
2. Emit the review using the standard template in [output-and-triage.md](references/output-and-triage.md): **Scope & Profile**, **Verdict (`APPROVE` | `APPROVE WITH SUGGESTIONS` | `REQUEST CHANGES`)**, **Findings by Severity**, **Strengths**, **Verification Evidence**, and **Coverage Ledger**.

## Receiving & Triaging External Review Feedback

When asked to evaluate or apply review comments (human or automated) or CI failures:

1. **READ**: Gather all general comments, inline threads (including out-of-diff comments), and CI failure logs without skipping any item.
2. **UNDERSTAND**: Restate each critique's technical claim in concrete domain terms—no performative agreement (`"Great catch!"`) and no blind patching.
3. **VERIFY**: Inspect actual source lines, callers, types, and tests to check whether the issue is real under the target's Runtime Profile.
4. **EVALUATE & ACT**: Fix confirmed red-line and scoped issues cleanly; file and link a tracking issue before resolving valid out-of-scope items; push back with code/test evidence on confirmed false positives per [pr-lifecycle.md](../../rules/git/pr-lifecycle.md#6-strict-review-thread-resolution-rules) and [gates-and-triage.md](../../rules/review/gates-and-triage.md).

## Detailed References

- [Runtime-Profile Calibration Matrix](references/profile-calibration.md): Classifying `game-agent` packages and standalone projects into Profiles A–D, with profile-specific risks and explicit N/A exclusions.
- [Twelve-Dimensional Audit Guide](references/dimension-audit-guide.md): Concrete TypeScript/Node.js inspection checks per dimension plus repo-specific false-positive traps (`check-headers.ts` exemptions, `.ts` relative imports, `ctx.get()`, cohesive file-size relaxation, test port stubs).
- [Confidence Scoring, Templates & Triage](references/output-and-triage.md): `0–100` confidence rubric, severity definitions, report format, isolated subagent prompt template, and PR triage rules.
