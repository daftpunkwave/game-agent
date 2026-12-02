# Twelve-Dimensional Coding and Review Criteria

This document is the authoritative **coding and review standard** for **game-agent**, subordinate to [AGENTS.md](../../../AGENTS.md). Use its **Author** rules proactively while designing and writing code, and its **Review** rules when self-reviewing, auditing diffs, or triaging external reviews.

---

## 0. Runtime-Profile Calibration

Engineering rigor must match the target's actual runtime posture. Never impose distributed-server machinery on pure offline modules, and never apply local-script assumptions to high-density clusters or untrusted network boundaries. Classify every change before authoring or reviewing:

| Profile | Typical Targets | Primary Risks & Non-Negotiables | Calibrated / Not Applicable (N/A) |
|---|---|---|---|
| **A. Pure Local / Deterministic Core** | `behavior/behavior-tree`, `core/decision`, `core/agent-runtime`, `transport/transport-simulated`, local offline CLI subcommands, pure `util/*`, `scripts/*` | Deterministic ports (`Clock`, `Rng`, `IdGenerator`), zero Node I/O in cognition packages, strict invariants, minimal code without wrapper bloat | Network retries, HTTP/WS auth, distributed concurrency, horizontal cluster scaling |
| **B. Server, Fleet & Networked Boundary** | `boot/app` (`GameAgentHost`, `AgentScheduler`), `fleet`, `host/*`, `api/*`, `sdk/*`, `llm/*`, `transport/transport-mcp`, `protocol/*` gateways | Single-flight turn locks, bounded memory across thousands of sessions, non-blocking async I/O, per-agent fault backoff, timeouts + `AbortSignal`, idempotency / `in-doubt` safety, auth/visibility/prompt-injection boundaries, prefix-cache stability | Skipping timeouts/cancellation, blocking synchronous I/O, or sharing mutable per-session state |
| **C. Local Host OS, Process & Persistence** | `fs/*`, `shell/*`, `sandbox/*`, `subprocess/*`, `terminal/*`, `ptc-runtime/*`, `storage/*`, `session/*`, `credentials/*`, `jobs/*`, `subagent/*` | OS sandbox/ACL boundaries (Win32 Job Objects & ACL vs POSIX), path traversal prevention, scrubbed env, atomic writes, SQLite/JSONL migration safety, deterministic `ctx.effect()` cleanup of child processes/PTYs/handles | Assuming POSIX-only semantics on Windows or omitting crash-safe atomic persistence |
| **D. Docs, Bundles & Build Config** | `docs/`, `README*.md`, `*.i18n.yaml`, `bundle/*`, `package.json`, `tsconfig.json` | Source-verified claims, bilingual pairing, single-line prose wrapping, valid links/anchors, wordcount budgets, `sync:projects` / `sync:notices` | Runtime concurrency, HTTP/network tuning |

When reviewing standalone scripts, examples, or external tools, infer the matching posture (offline local vs. networked concurrent service vs. OS automation) and mark inapplicable checks `N/A`.

---

## 1. Correctness

- **Author**: Model state machines explicitly (for example `IntentLedger`: `recorded -> sent -> accepted -> succeeded | failed | overdue | in-doubt`), preserve fixed stage orders (`IngressGateway.accept`: settle -> crop -> tag -> store; `cropFields`: whitelist -> coarsen -> budget), match settlements strictly by server-issued correlation IDs, and enforce invariants in types rather than callers' memory.
- **Review**: Verify business logic, state transitions, concurrency ordering, arithmetic bounds, and invariants against domain specs and TypeScript contracts. Flag blind retries of resource-spending actions when `!honorsIdempotencyKey` or misclassifying mid-flight send errors as `failed` instead of `in-doubt`.

## 2. Edge Cases & Local Error Handling

- **Author**: Guard `null`, `undefined`, empty collections, invalid enums, out-of-range numbers, `NaN`, timeouts, promise rejections, and `AbortSignal` cancellation at boundaries. Release sockets, timers, file handles, PTYs, and listeners deterministically via `ctx.effect()` or `try/finally`. Never write empty `catch {}` blocks or mask failed validation with optimistic fallbacks.
- **Review**: Trace failure, timeout, cancellation, midnight schedule wraparound, and empty-input paths. Reject silent exception swallowing, resource leaks on error paths, or redundant defensive branches guarding impossible internal states.

## 3. Security & Trust Boundaries

- **Author**: Keep authentication, credential resolution, quota enforcement, visibility cropping, path confinement, and prompt-injection tagging inside trusted backend/gateway boundaries. Treat LLM tool calls strictly as `ProposedCommand` proposals, place external player text in tagged `UntrustedText` slots (never interpolated into system prompts), mask secrets across UI/API/traces, and scrub child-process environments.
- **Review**: Check for pre-crop intel leakage into the blackboard, conditions, or model context; hardcoded or leaked secrets; unvalidated path/command inputs (Profile C); and missing method-level access checks (`remote-access` or token cookies in Profile B). *(Profile A offline tools with no untrusted input focus on visibility/tagging invariants if protocol-adjacent and omit network auth.)*

## 4. API & Protocol Contracts

- **Author**: Keep package `exports` (`@game-agent/source`, `types`, `default`, generated `./typert`/`./remote`), HTTP/WS/MCP/JSON-RPC schemas, and DTOs explicit, minimal, and consistent in `null` vs `undefined` semantics without leaking internal or vendor types. Follow kernel plugin export rules (default-export service classes; named-export `name`, `inject`, `Config`, `apply` for function plugins; use `ctx.get()` for optional services).
- **Review**: Verify schema consistency, breaking-change impact, clean public surface area, and that callers, tests, and package READMEs match any updated contracts.

## 5. Decoupling & Single Responsibility

- **Author**: Build capabilities behind explicit versioned ports (`TransportAdapter`, `ModelAdapter`, storage/fs/shell seams) and `@game-agent/kernel` services so transport or UI changes never leak into core BT, decision, or runtime packages. Keep files focused on one domain seam (target <= ~1,000 lines; relax when a file has strong functional cohesion, consists mainly of cohesive utility/internal helpers, or has another sound engineering reason; hand-written production source files must never exceed **3,000 lines**, exempting generated artifacts, dependency manifests/lockfiles, and snapshots/fixtures), inject `Clock`, `Rng`, `IdGenerator`, and `SecretStore` instead of reading ambient globals, and avoid forwarding-only wrapper shells.
- **Review**: Flag core logic coupled to concrete transports/UI/vendor SDKs, ambient `Date.now()`/`Math.random()`/`process.env` inside deterministic core paths, god objects, unnecessary `wrapper hell`, or hand-written production files exceeding 3,000 lines (or > ~1,000 lines without clear cohesion/utility justification).

## 6. Dependency Governance

- **Author**: Keep package dependencies a strict unidirectional DAG obeying `ALLOWED_GROUPS` for layered packages and Host/Client compiler-face separation (`scripts/check-boundaries.ts`, `scripts/compiler-faces.ts`). Import packages only via declared `exports`, use explicit `.ts` extensions in relative imports, isolate third-party SDKs behind adapter packages (`@modelcontextprotocol/*` in `transport` and `mcp`, model SDKs in `llm`), keep `COGNITION_PACKAGES` (`behavior-tree`, `decision`, `agent-runtime`) free of Node file/process/network I/O, and run `pnpm sync:projects` / `pnpm sync:notices` after dependency edits.
- **Review**: Verify zero cycles or upward imports, zero Host/Client face crossings, zero deep `@game-agent/*/src/...` imports, zero unused runtime declarations in `package.json`, approved dependency licenses only, and up-to-date `tsconfig` project files / `THIRD_PARTY_NOTICES.md`.

## 7. Performance & Scalability

- **Author**:
  - *Profile B (Server / High-Density Cluster)*: Design for thousands of concurrent agent sessions—avoid unbounded in-memory arrays/maps, synchronous FS/CPU work on the event loop, repeated deep cloning, and per-turn LLM prefix-cache invalidation (keep system prefix and sorted tool lists deterministic); schedule with tree `wakeAt` rather than busy-polling.
  - *Profile A / C*: Keep algorithms free of accidental quadratic hot spots, bound large tool/process outputs via spill/retention policies, and avoid premature micro-optimizations that obscure correctness.
- **Review**: Calibrate strictly to runtime profile—treat unbounded session state, blocking event-loop I/O, and prefix-cache churn as major defects in Profile B, while rejecting speculative distributed-cache/micro-optimization demands on Profile A offline code.

## 8. System Resilience

- **Author**:
  - *Profile B / C (External Network, LLM, MCP, Subprocesses)*: Define explicit timeouts, bounded retries with backoff (only where idempotent), `AbortSignal` propagation, per-agent single-flight turns with exponential fault backoff so one faulty agent never stalls others, and graceful degradation when upstream dependencies stall.
  - *Profile A (Pure Local / Deterministic Core)*: Fail fast with clear structured errors and atomic state updates; never add synthetic network retry loops.
- **Review**: Verify external I/O boundaries enforce timeouts, cancellation, and safe partial-failure recovery (`in-doubt` semantics for non-idempotent spend); verify local pure functions do not silently retry deterministic errors.

## 9. Maintainability

- **Author**: Keep functions small with shallow nesting and early returns. Extract one shared helper or data-driven mapping instead of duplicating non-trivial logic, replace magic constants with named domain constants, keep diffs minimal and targeted, and strip all `console.log`, `debugger`, commented-out code, and `TODO`/`FIXME`/`XXX`/`HACK` markers before delivery.
- **Review**: Flag copy-pasted non-trivial branches, high cognitive complexity, unnamed magic numbers, leftover debug/marker artifacts, and unrelated drive-by refactors.

## 10. Intent-Oriented Naming

- **Author**: Follow [Naming & File Headers](../conventions/naming-and-headers.md): use domain-precise English identifiers (`PascalCase` types/classes, `camelCase` values/functions, `UPPER_SNAKE_CASE` constants, `kebab-case` files/dirs), preserve concrete adapter names (`OpenAiCompatibleAdapter`), isolate prompts/user text in dedicated prompt/`locale/` modules, never use blacklisted names (`temp`, `tmp`, `MyManager`, `DataHandler`, `CommonUtil`), and qualify generic nouns (`Manager`, `Utils`, `Processor`).
- **Review**: Flag non-English identifiers/comments/messages (outside explicit `locale/`/`i18n` modules), blacklisted names, and unqualified generic names.

## 11. Documentation & Headers

- **Author**: Comment **why** (invariants, ordering rules, trade-offs) rather than **what**; add TSDoc on exported APIs; open hand-written source files with the header required by `scripts/check-headers.ts` (`Responsibilities:`, `Contracts:`, `Constraints:` by default; module TSDoc for listed `TSDOC_HEADER_PREFIXES`; export-level TSDoc for `packages/kernel/`); update bilingual docs (`*.md`, `*.zh.md`, `*.i18n.yaml`) alongside behavior, config, or export changes.
- **Review**: Verify file headers match the package's `check-headers.ts` tier and current code behavior, comments stay factual and self-contained (zero private plan/chat IDs), and affected documentation pairs stay in sync.

## 12. Testing Effectiveness

- **Author**: Place tests under package `tests/` (never `src/`), assert concrete state transitions, cropped fields, intent states, and error/timeout/security outcomes (never `toBeDefined`-only checks), keep tests deterministic and order-independent via injected ports (`Clock`, `Rng`, `TransportAdapter` stubs) and `test-support` rigs, and verify regression tests fail before a fix and pass after.
- **Review**: Flag weak existence-only assertions, brittle internal private mocks, order-dependent shared state, missing failure/boundary/security paths, or assertions weakened/skipped to force a green run.

## 13. Final Verification

- **Author & Review**: Run change-scoped checks after the final edit (`pnpm check:docs` for docs, `pnpm check:static` for static boundary/header/notice/doc checks, or `pnpm check` for runtime changes) per [Verification & Testing](../testing/verification-and-testing.md) and [Gates & Triage](gates-and-triage.md), inspect the full `git diff`, and report only directly observed commands, counts, and outcomes.
