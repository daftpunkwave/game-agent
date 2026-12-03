# Local Verification, Testing Standards & Delivery Criteria

This document defines change-scoped verification tiers, test quality rules, and delivery reporting standards for **game-agent**, subordinate to [AGENTS.md](../../../AGENTS.md).

---

## 1. Change-Scoped Verification Tiers

Match local checks to the actual scope of your changes:

- **Documentation-Only Changes (`*.md`, `*.i18n.yaml`, docs)**:
  - Run `pnpm check:docs` (pairing completeness/hashes, single-line paragraph wrapping, relative links and heading anchors, wordcount budgets, package README summaries and templates) and `git diff --check`.
  - Skip unrelated runtime unit/build suites.
- **Comments / File-Header-Only Changes (no executable changes)**:
  - Run the build, which type-checks everything (`pnpm build`), and the boundary and header checks (`pnpm check:boundaries`, `pnpm check:headers`); after changing dependencies or package entries, also run `pnpm check:notices` and `pnpm check:smoke`.
  - Skip full runtime test suites.
- **Runtime Code, Protocol, Bug Fix, or Refactor Changes**:
  - Run `pnpm check:plan --base origin/main` and affected checks during iteration. After the final edit, run `pnpm check:affected --base origin/main --certify` on the current platform and complete every other platform selected by the plan through CI certification before merging. `pnpm check` remains the explicit full current-platform keyless gate; run it when changing global verification/toolchain inputs or when the plan cannot safely narrow scope.
  - Keep fast source tests, heavy source integration and plain-Node compiled-artifact verification separate. Missing mandatory prerequisites or unclassified E2E suites fail verification rather than silently skipping.

### Delivery Evidence
Report only directly observed command outputs, exact test counts, and verified file paths. Never leave `TODO` placeholders, commented-out blocks, or debug logs behind.

---

## 2. Testing Standards

### 2.1 Strong Assertions & Anti-Fragile Design
- Assert concrete state transitions, filtered fields, intent states, and error paths—never rely on weak existence checks alone.
- Keep every test idempotent, isolated, and order-independent.
- Test real behavior across public ports (`Clock`, `Rng`, `TransportAdapter` stubs) rather than mocking private internals.

### 2.2 Core Coverage Dimensions
- **Happy Paths**: End-to-end BT tick, LLM decision loop, tool dispatch, and async push settlement.
- **Failure & Timeout Paths**: Transport errors, quota exhaustion, budget circuit breakers, and timeout reconciliation (`timeout_reconciling`).
- **Edge Cases**: Empty arrays, boundary numbers, schedule midnight wraparound, and concurrent turn guards.
- **Security Boundaries**: Prompt-injection blocking, 3-stage visibility stripping, and API key masking.

### 2.3 Never Weaken Failing Tests
When a test reveals a real defect in implementation code, fix the implementation—never relax or delete assertions to force a green build.
