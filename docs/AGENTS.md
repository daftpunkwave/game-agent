# AGENTS.md — The Documentation Standard

This file defines document structure, Markdown tiers, writing rules, and `verify-doc-budgets` ceilings for **game-agent**, subordinate to [AGENTS.md](../AGENTS.md).

## Document structure

These rules apply to human-facing documentation; agent instruction files (`AGENTS.md`, `.agents/rules/`) and `THIRD_PARTY_NOTICES.md` follow their own formats. A document's subject and tree position fix its scope: describe its own subject at appropriate detail and direct children only by purpose, responsibility, and high-level behavior; link to the owning descendant for lower-level detail. Document type does not widen that scope. A reference may be exhaustive only about its own subject. Testing mechanisms, fixtures, and test rigs belong at the lowest owning level; higher documents link there.

Classify every in-scope document as a tutorial or reference. Tutorials follow an ordered path to an outcome and introduce only what each step needs. References define a lookup scope and current behavior without a teaching sequence. Separate substantial tutorial and reference content; label a section when either part is small.

Before writing a tutorial, privately classify the reader's starting knowledge and each concept as beginner, intermediate, or advanced. Establish prerequisites before dependent concepts, increase difficulty gradually, and move unnecessary advanced material to a later tutorial or reference.

Author in this order: locate the document in the tree; set its permitted detail; choose tutorial or reference; for a tutorial, order concepts by prerequisite and difficulty; relocate descendant-owned detail; replace lower-level explanations with links to their owners.

## The tier taxonomy: one home per fact

Each fact has one home: the tier whose job it is; elsewhere, link there.

| Tier | Job | Does NOT belong there |
|---|---|---|
| Root `AGENTS.md` | Standing orders: rules an agent needs in context in every session, linking its specialized owner | Stories, worked examples, situational procedures, anything restated from a linked home |
| Subtree `AGENTS.md` (`docs/`, `packages/`) | Orders specific to that subtree | Repo-wide rules the root file already carries |
| [architecture.md](architecture.md) | Ordered cross-layer map: headless game client model, gateways, ledger, inbox, behavior tree, decisions, kernel composition, fleet, trace; read before changing `packages/` | Exhaustive per-package detail (→ package READMEs), type inventories (→ subsystems), step-by-step setup (→ development.md) |
| [subsystems/](subsystems/README.md) | Reference pages by domain subsystem: contracts, data types, lifecycle, and module boundaries | Behavior narration across layers (→ architecture.md), single-package setup |
| [cookbook/](cookbook/README.md) | Step-by-step how-tos with verified commands and checks | Exhaustive subsystem references (→ subsystems/), repo-wide policy |
| [user/](user/README.md) | User and operator guides: running agents locally, simulation, behavior tree editing, fleet operations, profiles | Contributor setup (→ development.md), internal module design |
| Package README | The per-package contract: use, configuration or entry point, folded implementation design, Model Experience, Known Limitations and Deferred Work, Dev Note | JSDoc restatement, other packages' concerns, unverified install commands |
| [development.md](development.md) | Contributor setup, TypeScript composite project layout, Typert generation, daily workflow, CI summary | Package contracts (→ package READMEs), exhaustive gate source prose (→ scripts/README.md) |
| [testing.md](testing.md) | Verification tiers, Vitest source-condition resolution, deterministic ports, simulation and smoke checks | Package-specific test fixtures (→ package READMEs) |
| [glossary.md](glossary.md) | Canonical definitions of domain and runtime concepts | Implementation internals (→ subsystems/ and package READMEs) |
| [i18n/](i18n/README.md) | Bilingual pairing contract, translation rules, terminology glossary, style samples | Unrelated documentation policy |
| Skills (`.agents/skills/`) | Reusable agent workflows, templates, and review checklists | Product and runtime contracts (→ docs or source) |

## Writing rules

- **Document current state.** Keep history in git commits and pull requests. Documentation describes live mechanisms, verified commands, and real package behavior as implemented today; never assert roadmap items as shipped.
- **One physical line per paragraph** (`verify-md-wrap`): use editor soft-wrap. Code blocks, tables, and list structure keep their formatting; code comments stay under readable column limits.
- **Pairs update together**: every in-scope document maintains an English file (`foo.md`), a Simplified Chinese sibling (`foo.zh.md`), and a section-keyed consistency record (`foo.i18n.yaml`) per [docs/i18n/README.md](i18n/README.md). Terminology-guided single-pass edits update both sides together and re-record with `pnpm run verify:translation-pairing --write <pair>`.
- **Follow source truth.** Verify exported names, `Context` keys, event names, `Config` fields, CLI flags, and scripts against actual repository files before writing.
- **Write directly.** Name concrete actors, commands, types, and files. Avoid speculative prose, redundant qualifiers, and vague labels.

## Wordcount Budgets

[scripts/doc-budgets.manifest.json](../scripts/doc-budgets.manifest.json) sets standing-doc word ceilings (`wc -w` token count); `pnpm run verify:doc-budgets` rejects excess or missing files.

When a budgeted document exceeds its ceiling:

1. **Relocate** content that belongs in another tier; leave a one-line link if needed.
2. **Condense** content that belongs here but can be shorter.
3. **Raise** the ceiling only when required content genuinely needs the space; justify the manifest diff in the pull request.

## The slop checklist

Hunt these in any document during authoring and review:

- Duplicated rules: search a distinctive phrase; keep one home and link the rest.
- Roadmap-as-reality confusion: clearly separate implemented capabilities from planned items, and keep roadmap promises out of package reference contracts.
- Hand-restated JSDoc or full API inventories when code links or subsystem pages own them.
- Reasoning transcripts: step-by-step implementation narration or test walkthroughs; keep only the resulting contract and rationale.
- Paragraph walls: split multi-topic paragraphs or demote detail to its owning tier.
- Emphasis inflation: reserve bold for the clause that changes behavior.

## Repository references

Use relative Markdown links for repository files and check every link and heading fragment with `pnpm run verify:md-links`. On the English side of a paired document, relative links to paired documents point to `.md`; on the Chinese side, they point to `.zh.md` when the target is in the active bilingual corpus.
