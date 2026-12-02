# Confidence Scoring, Output Format & Triage Protocol

## Summary

Use this reference to score candidate review findings, eliminate false positives, structure review reports, dispatch isolated subagent reviews, and triage external review threads consistently.

## 1. Confidence Scoring Rubric (`0–100`)

Score every candidate issue independently before including it in the report:

| Score | Meaning | Action |
|---|---|---|
| **90–100** | Proven bug, violated invariant, security/secret leak, or gate failure verified directly in read code, types, or command output | **Report** as `[BLOCKER]` or `[IMPORTANT]` with exact `file:line` and concrete failure path |
| **80–89** | Strong architectural, concurrency, resilience, or test-quality defect supported by inspected code and contracts | **Report** under appropriate severity with concrete fix direction |
| **50–79** | Suspicious pattern whose real impact depends on unread callers, config defaults, or external runtime assumptions | **Inspect callers/tests first**; if still unconfirmed, either omit or surface under `[QUESTION]` explicitly stating what remains unverified |
| **0–49** | Speculative guess, style preference covered by formatters, or requirement belonging to a different Runtime Profile | **Drop silently**—never pad a review with low-confidence noise |

## 2. Severity Tiers

- **`[BLOCKER]`** *(Must fix before commit/merge)*: Zero-tolerance red lines—real bugs (state/logic/concurrency errors, resource leaks, broken `in-doubt`/idempotency invariants), security or trust-boundary leaks (prompt-injection interpolation, pre-crop data leak, auth bypass, path traversal), secret leakage, hand-written production source files exceeding 3,000 lines, Host/Client compiler-face crossings, or failing required CI/repository gates.
- **`[IMPORTANT]`** *(Should fix before merge unless proven out-of-scope and tracked)*: Core-to-adapter coupling, boundary/DAG drift, missing timeouts/`AbortSignal` or blocking event-loop I/O in Profile B/C, unbounded session memory or prefix-cache churn in Profile B, swallowed exceptions, duplicated non-trivial logic, bloated files > ~1,000 lines lacking cohesion/utility justification, weak or brittle tests, missing required headers/English-only violations.
- **`[SUGGESTION]`** *(Optional improvement)*: Concrete readability, naming, or local simplification ideas with clear maintenance payoff and `>=80` confidence.
- **`[QUESTION]`** *(Needs author verification)*: `50–79` confidence uncertainty where context outside the inspected diff determines whether behavior is safe.

## 3. Structured Review Report Template

```markdown
## Code Review Summary

- **Scope**: `<branch/commit-range or paths>`
- **Runtime Profile**: `<Profile A / B / C / D (and N/A rules applied)>`
- **Verdict**: `APPROVE` | `APPROVE WITH SUGGESTIONS` | `REQUEST CHANGES`

### Findings

#### [BLOCKER] <Concise title> (`<file>:<line>`)
- **Dimension**: `<#N Name>` | **Confidence**: `<80-100>`
- **Why it matters**: <Concrete failure mode, violated invariant, or contract impact>
- **Suggested fix**: <Minimal, root-cause change preserving existing boundaries>

#### [IMPORTANT] ...
#### [SUGGESTION] ...
#### [QUESTION] ...

*(If none, write `No blocking or important issues found in the inspected scope.`)*

### Strengths
- <1–3 concise, factual observations of sound design or thorough verification>

### Verification Evidence
- `<command>`: `<exact observed pass/fail/counts, or "Not run (read-only review)">`

### Coverage Ledger
- `Inspected`: `<list of reviewed files>`
- `Context-Read`: `<callers, package.json, tests read for verification>`
- `Skipped`: `<files intentionally excluded and why, or "None">`
```

## 4. Isolated Subagent Review Prompt Template

When delegating an unbiased review of your own substantial changes (`research` or `self` subagent):

```text
Perform an independent code review using `.agents/skills/wave-review/SKILL.md` and `.agents/rules/review/twelve-dimensional-criteria.md`.
- Scope: `<BASE_SHA>..<HEAD_SHA>` (or explicit file paths)
- Intended behavior / spec: `<concise summary of requirements and constraints>`
- Expected Runtime Profile: `<Profile A / B / C / D>`
Return only verified findings (`Confidence >= 80` or explicit `[QUESTION]` at `50-79`), exact `file:line` citations, observed gate results, and your Coverage Ledger. Do not modify files.
```

## 5. Receiving & Triaging Review Comments

Follow [gates-and-triage.md](../../../rules/review/gates-and-triage.md) and [pr-lifecycle.md](../../../rules/git/pr-lifecycle.md#6-strict-review-thread-resolution-rules) for every incoming comment:

1. **Confirmed Red Line or Scoped Defect**: Fix cleanly at root cause, verify with scoped tests/checks, and reply citing commit/check evidence.
2. **Confirmed Valid but Out-of-Scope**: Open a tracking GitHub issue, link it in the thread reply, then resolve.
3. **Confirmed False Positive**: Cite exact source code, types, or runtime profile bounds proving why the alert does not apply—never silence or apply harmful bloat just to appease a reviewer.
4. **Ambiguous Feedback**: Ask for clarification on the unclear item before making speculative edits.
