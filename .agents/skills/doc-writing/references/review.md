# Review criteria

## Summary

Review documentation by whether a newcomer or maintainer can act safely on it, whether every claim matches current source and tests, and whether English and Chinese sides convey identical facts and structure. Run `pnpm check:docs` and `git diff --check` before delivery.

## Table of Contents

- [Newcomer test](#newcomer-test)
- [Evidence review](#evidence-review)
- [Package README review](#package-readme-review)
- [Verification](#verification)
- [Dev Note](#dev-note)

## Newcomer test

A professional engineer without prior repository context should be able to answer within three to five linked pages: what a component does, how to configure or call it safely, where state lives, which package owns each boundary, how failures behave, and where source code lives.

## Evidence review

Verify every claim against its authoritative owner: `package.json` for package names, `exports`, dependencies, and bundle declarations; `src/` for exported APIs, `Context` keys, event names, `Config` fields, and invariants; `apps/cli/src/` for CLI subcommands and flags; `scripts/` for check commands; and `tests/` for exercised behavior and failure paths. Never treat unimplemented roadmap items or another repository's conventions as shipped behavior.

## Package README review

Check each package README for:

- valid frontmatter (`description`, `kind`) matching the package's actual repository position and exports;
- an English `## Summary` within 100 words stating what the package does without internal role narration;
- accurate usage, configuration, or entry-point examples matching the assigned `kind`;
- a folded `## Understand the implementation` section with concept-level design notes and a verified source-map table;
- canonical `## Model Experience`, `## Known Limitations and Deferred Work`, and nested `### Dev Note`;
- a complete, line-aligned Simplified Chinese sibling (`README.zh.md`) and up-to-date `README.i18n.yaml`.

## Verification

Run these documentation checks from the repository root:

```sh
pnpm run verify:translation-pairing --write <pair>
pnpm check:docs
git diff --check
```

## Dev Note

None.
