# Page structure and hierarchy

## Summary

Each page opens with a brief front door before exposing operational depth or implementation internals. Cross-package learning and reference material lives under `docs/`, directory indexes sit inside each top-level directory (`apps/`, `examples/`, `scripts/`, `.github/`, `.agents/`), and package contracts live beside package code. A final folded Dev Note isolates active maintainer context from stable contracts above it.

## Table of Contents

- [Page order](#page-order)
- [Section progression](#section-progression)
- [Documentation hierarchy](#documentation-hierarchy)
- [Further Exploration](#further-exploration)
- [Dev Note ownership](#dev-note-ownership)
- [Dev Note](#dev-note)

## Page order

Use this order for authored human-facing pages when the template calls for it:

1. YAML metadata (required for all `packages/` READMEs).
2. H1 title.
3. Language switcher (`English | [中文](<file>.zh.md)` or `[English](<file>.md) | 中文`).
4. `## Summary` (`## 概述`): three to five sentences stating what the reader can do or observe, why it matters, and its primary boundary (≤ 100 words in English package READMEs).
5. `## Table of Contents` (`## 目录`): links to H2 sections.
6. Stable content ordered from user-facing usage to folded developer implementation details.
7. Optional `## Further Exploration` (`## 进一步探索`) before the gated package tail.
8. For package READMEs: `## Model Experience`, `## Known Limitations and Deferred Work`, and nested `### Dev Note`. For non-package pages: optional final `## Dev Note`.

## Section progression

Open every substantive H2 with a short orienting paragraph before tables, code blocks, or H3 subsections. Order content from basic use, to advanced configuration and limits, to developer internals behind `<details>` folds. Keep folded developer detail conceptual with a concise source-map table linking `src/` files rather than duplicating JSDoc catalogs.

## Documentation hierarchy

Organize documentation by audience and ownership:

```text
README.md / CONTRIBUTING.md / SECURITY.md
docs/
  AGENTS.md
  README.md
  architecture.md
  development.md
  testing.md
  glossary.md
  kernel-primer.md
  i18n/
  cookbook/
  subsystems/
  user/
packages/
  AGENTS.md
  README.md
  <group>/README.md
  <group>/<pkg>/README.md
apps/README.md, apps/cli/README.md
examples/README.md, examples/*/README.md
scripts/README.md
.github/WORKFLOWS.md
.agents/README.md
```

## Further Exploration

Link three to seven adjacent pages ordered from closest prerequisite to deeper reference, with a short phrase explaining what each adds.

## Dev Note ownership

Keep `Dev Note` strictly non-authoritative. Write `None.` (`无。`) when no open questions or maintainer context exist.

## Dev Note

None.
