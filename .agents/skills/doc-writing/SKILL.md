---
name: doc-writing
description: Create, restructure, review, or audit game-agent Markdown documentation and package READMEs using audience-first hierarchy, kind-mapped YAML metadata, bilingual line alignment, summary/contents navigation, progressive user-to-developer detail, source-verified claims, and repository validation.
---

# game-agent Documentation Standard

## Summary

The game-agent documentation standard keeps every page searchable, newcomer-readable, and accurate against source code, tests, and CLI outputs. Apply root [AGENTS.md](../../../AGENTS.md), [docs/AGENTS.md](../../../docs/AGENTS.md), and [packages/AGENTS.md](../../../packages/AGENTS.md) first, then follow this workflow for kind-mapped metadata, progressive detail, line-aligned bilingual pairs, and automated gate validation. Preserve one owner per fact so architecture, subsystems, cookbooks, guides, package READMEs, and scripts each keep their own kind of truth.

## Table of Contents

- [Workflow](#workflow)
- [Fact-check procedure: verify against source and runtime](#fact-check-procedure-verify-against-source-and-runtime)
- [Kind system and templates](#kind-system-and-templates)
- [Voice rules](#voice-rules)
- [Quality criteria](#quality-criteria)
- [Wordcount budgets](#wordcount-budgets)
- [Detailed references](#detailed-references)
- [Validation](#validation)
- [Dev Note](#dev-note)

## Workflow

Follow this sequence for each requested scope. Keep the common reader path brief, but do not omit failures, ownership, limitations, or required contracts merely to reduce words.

1. Read root [AGENTS.md](../../../AGENTS.md), [docs/AGENTS.md](../../../docs/AGENTS.md), and [packages/AGENTS.md](../../../packages/AGENTS.md) when working under `packages/`.
2. Classify the page by one primary job and reader: user/operator guide, contributor tutorial, architecture overview, subsystem reference, package/group reference, directory README, or i18n rule document.
3. Place the page at its nearest owner: keep package contracts beside package code under `packages/<group>/<pkg>/README.md`, group maps at `packages/<group>/README.md`, directory maps inside each directory, and cross-package documentation under `docs/`.
4. Inspect `package.json`, `src/`, `locale/`, `game-agent.patch.yml`, and `tests/` before writing any claim.
5. Assign YAML frontmatter (`description` and `kind`) for package and group READMEs, then write `Summary`, `Table of Contents`, user-facing content, folded developer-facing content, optional `Further Exploration`, canonical `Model Experience` and `Known Limitations and Deferred Work`, and final `Dev Note`.
6. Write or update the Simplified Chinese counterpart (`*.zh.md`) in the same pass under [docs/i18n/terminology.md](../../../docs/i18n/terminology.md) and [docs/i18n/translation-rules.md](../../../docs/i18n/translation-rules.md), keeping structure, code blocks, and physical line counts aligned.
7. Run `pnpm check:docs` and `pnpm verify:translation-pairing --write <pair>` after editing, then re-read the diff for factual accuracy and brevity.

## Fact-check procedure: verify against source and runtime

Documentation states how game-agent behaves today. Never carry commands, configuration keys, defaults, exports, or limitations from another repository or from memory without verifying them in the current checkout.

1. **Classify the package before writing usage guidance.** Inspect `package.json` for `gameAgent.bundle.patch` (`package-bundle`), and inspect `src/index.ts` plus service implementations (`export default`, `export function apply`, or exported kernel `Service` subclasses such as `GameAgentHost` or `ConsoleExporter`) to separate `package-reference` plugins from `package-library` plain module APIs.
2. **Verify every symbol, event, `Context` key, and config field.** Check `declare module '@game-agent/kernel'`, `Schema.*` / TypeScript config interfaces, and `exports` in `package.json` directly from source.
3. **Verify every CLI command and script against actual implementation.** Check `apps/cli/src/main.ts`, `apps/cli/src/args.ts`, `apps/cli/src/commands/*`, and root `package.json` scripts before documenting flags, defaults, or exit codes.
4. **Separate shipped capabilities from roadmap items.** Never present roadmap items as currently implemented behavior.
5. **Re-record the bilingual sidecar after every edit.** Run `pnpm verify:translation-pairing --write <pair>` so `*.i18n.yaml` reflects the confirmed pair.

## Kind system and templates

The `kind` frontmatter field selects one README template in [`templates/`](templates/):

- `package-group` → [templates/package-group.md](templates/package-group.md): `packages/README.md` and every `packages/<group>/README.md` — orient the family, map its direct packages, and link owning docs.
- `package-reference` → [templates/package-reference.md](templates/package-reference.md): a kernel service or `apply` plugin — use/configuration, folded implementation and source map, `Further Exploration`, `Model Experience`, `Known Limitations and Deferred Work`, and `Dev Note`.
- `package-library` → [templates/package-library.md](templates/package-library.md): a plain module or type library with no plugin surface — when to use it, entry point example, folded implementation, `Further Exploration`, `Model Experience`, `Known Limitations and Deferred Work`, and `Dev Note`.
- `package-bundle` → [templates/package-bundle.md](templates/package-bundle.md): a package declaring `gameAgent.bundle.patch` — profile composition, provided rows, override rules, folded patch mechanics, `Model Experience`, `Known Limitations and Deferred Work`, and `Dev Note`.

## Voice rules

- **Summary says what the subject does.** State what a user, operator, or developer can do with the subject, when to choose it, and its main boundary in 3 to 5 sentences (at most 100 words in English package READMEs). Avoid narrating internal identity unless readers directly interact with it.
- **Developer sections explain concepts, not exhaustive catalogs.** Folded implementation content covers design concepts, lifecycle/dataflow, and a concise source-map table linking files. Do not restate JSDoc line by line.
- **Dev Note isolates non-authoritative context.** Put unresolved design questions or temporary notes only in the final folded Dev Note, or write `None.` (`无。`) when none apply.
- **Current state only.** Describe implemented behavior accurately and neutrally without hype or speculation.

## Quality criteria

- **Brief**: the common path stays concise while deeper contracts remain one link or fold away.
- **Intuitive**: prerequisites precede dependent concepts, and headings match searchable domain terms.
- **Accurate**: every symbol, config field, path, command, and constraint matches source truth.
- **Aligned**: English and Chinese pairs communicate identical substance, structure, and line count.

## Wordcount budgets

`pnpm run verify:doc-budgets` checks standing documentation against ceilings in [scripts/doc-budgets.manifest.json](../../../scripts/doc-budgets.manifest.json), following the relocate-condense-raise policy in [docs/AGENTS.md](../../../docs/AGENTS.md#wordcount-budgets).

## Detailed references

- [Metadata, links, and bilingual pairs](references/metadata-links-i18n.md): frontmatter fields, `kind` derivation, description rules, relative links, line alignment, and `*.i18n.yaml` sidecars.
- [Page structure and hierarchy](references/structure-hierarchy.md): section order, progressive depth, folder placement, and Dev Note ownership.
- [Page style](references/style.md): short Summary, controlled technical English, `-----` separators, `<details>` folds, and emphasis discipline.
- [Review criteria](references/review.md): newcomer test, evidence verification, package README checklist, and validation commands.

## Validation

Run `pnpm check:docs` (which executes pairing, wrapping, link/anchor resolution, doc budgets, package summary length, and doc standard checks) and `git diff --check` before delivery.

## Dev Note

None.
