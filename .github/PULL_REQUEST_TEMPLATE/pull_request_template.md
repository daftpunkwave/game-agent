<!--
Pull Request template. Adapt sections dynamically to match the actual scope of your changes:
- Omit "Related Issues" if there are no linked issues, PRs, or discussions.
- Omit optional sections ("Implementation Approach", "Notes for Reviewer", "Additional Context") for small, self-evident changes.
- Keep the headings as written. The what, why, and how that a section answers belong in its comment, not in its heading.
- Tailor the "PR Self-Review Checklist" to this change; the comment in that section explains how.
- Focus on Changed What & Why from a code/diff perspective so external reviewers can evaluate this PR independently.

Title format (Conventional Commits):
`<type>(<scope>): <imperative summary>`
Examples: `feat(bt): add shared plan board slot allocator`, `fix(gateway): preserve idempotency key across retries`
Common types: feat | fix | docs | refactor | perf | test | style | build | ci | chore | revert.
-->

## Related Issues

<!-- Optional. Use GitHub linking keywords (e.g. Fixes #123, Closes #45, Relates to #10). Omit this heading if none apply. -->

## Summary

<!-- What: briefly describe the scenario and concrete changes delivered in this PR. -->

## Motivation

<!-- Why: explain the technical motivation: defect fixed, missing capability, boundary gap, or architecture improvement. -->

## Implementation Approach

<!-- How (optional): describe key architectural choices, modified contracts, and trade-offs from a code perspective. -->

## Testing & Verification

<!-- Record exact local commands executed, test counts, and gate results (e.g. `pnpm check`, `git diff --check`). -->

## Compatibility & Impact

<!-- Mandatory. State any breaking changes, public API/contract updates, or runtime/migration impacts. If none, explicitly state "No breaking changes" and explain why. -->

## Notes for Reviewer

<!-- Optional. Highlight non-obvious logic, boundary constraints, or areas needing extra scrutiny. -->

## PR Self-Review Checklist

<!--
Tailor this checklist to the change instead of copying it unchanged:
- Keep each item below that applies to this PR and delete any that does not.
- Add an item for every further check this change calls for: copy it from the candidates below, or write your own when none fits.
- Check an item only after doing what it says. If an item holds only in part, reword it to state exactly what holds.

Candidate items, each listed under the change that calls for it:
- Package source changed:
  - [ ] **Boundary Integrity**: Dependencies stay single-direction and go through declared package entries; validation and security guards stay at the trust boundaries.
- Workspace dependencies changed or a package added:
  - [ ] **Project References**: Ran `pnpm sync:projects`; `pnpm check:boundaries` passes.
- Third-party dependencies changed:
  - [ ] **Notices & Licenses**: Ran `pnpm sync:notices`; every added dependency is approved and its license is on the allow list.
- Behavior or contracts changed:
  - [ ] **Headers & Docs**: File headers (`Responsibilities`, `Contracts`, `Constraints`), comments, and docs describe the new behavior.
- Bug fixed:
  - [ ] **Regression Test**: A test fails without the fix and passes with it.
- Tests added or changed:
  - [ ] **Strong Assertions**: Tests assert concrete outputs and error paths; no assertion was weakened or deleted to make a test pass.
- Public exports, wire formats, persisted data, or configuration changed:
  - [ ] **Compatibility**: Compatibility & Impact names every affected caller, stored format, and migration step.
- Snapshots or generated files changed:
  - [ ] **Output Review**: Compared every changed snapshot and generated file; the description explains each difference.
- More than one commit:
  - [ ] **Focused Commits**: Each commit holds one logical change under a Conventional Commits message.
- CI job or matrix entry renamed:
  - [ ] **Required Checks**: The `main` ruleset requires the renamed checks.
- Documentation or rules changed:
  - [ ] **Links & Anchors**: Relative links and heading anchors resolve, and tables render.
-->

- [ ] **Clean Diff**: Self-reviewed every changed line; removed debug logs, dead code, and leftover `TODO` markers.
- [ ] **Verified Locally**: Ran the local checks this change's scope calls for; Testing & Verification records the commands and results, and shows that any remaining failure is unrelated to this change.
- [ ] **Self-Contained**: Title and description explain the code changes clearly without relying on external private context or internal stage numbers.

## Additional Context

<!-- Optional. External references, protocol specs, or follow-up constraints. Omit if none. -->
