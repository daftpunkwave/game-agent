# Bilingual documentation

English | [中文](README.zh.md)

Documentation in **game-agent** is maintained in English and Simplified Chinese so human contributors, operators, and coding agents can read every guide, subsystem reference, directory index, and package contract accurately in either language. This document defines the pairing contract, consistency records, gate checks, scope, and exclusions; [translation-rules.md](translation-rules.md) defines translation and typography standards; [terminology.md](terminology.md) is the terminology source of truth.

## The pairing contract

- **Both languages carry equal authority.** Either side may be authored first, and the counterpart is updated in the same change so both sides always express the same contracts, prerequisites, and limits.
- **A pair consists of three sibling files.** Every in-scope document keeps the English source `foo.md`, the Simplified Chinese counterpart `foo.zh.md`, and the consistency record `foo.i18n.yaml` in the same directory.
- **Section-keyed consistency records.** `foo.i18n.yaml` stores one entry per heading section containing language-specific content (`/` for preamble text before the first heading, and `~2`, `~3`, … suffixes for repeated heading paths). Each entry holds 16-hex-character SHA-256 prefixes (`en` and `zh`) over that section's blocks outside fenced code blocks. Re-record a confirmed pair with `pnpm run verify:translation-pairing --write <pair>` (or `--write --all` for corpus updates).
- **Language switcher.** Every paired English file places `English | [中文](<name>.zh.md)` on the first non-empty paragraph immediately after its H1 heading, and its Chinese counterpart places `[English](<name>.md) | 中文` there.
- **Structural parity.** Paired files match one to one in frontmatter key order, heading depths and order, list types and item counts, table row and column counts, byte-identical fenced code blocks, and semantic link targets. Relative links to paired documents use `.md` on the English side and `.zh.md` on the Chinese side. Both languages use one physical line per prose paragraph (`pnpm run verify:md-wrap`) and pass relative link/anchor checks (`pnpm run verify:md-links`).

## The gate: verify-translation-pairing

`pnpm run verify:translation-pairing` (included in `pnpm check:docs` and `pnpm check`) mechanically enforces:

1. Every in-scope English document has its `.zh.md` counterpart and `.i18n.yaml` sidecar.
2. Every existing `.zh.md` or `.i18n.yaml` belongs to a complete, valid triplet (no orphaned translations or records).
3. Both files carry the required language switcher right below the H1 heading.
4. Structural signatures (headings, lists, tables, verbatim code blocks, and semantic relative links) match across the pair, and computed section hashes match the `.i18n.yaml` record.
5. Files listed in [scripts/translation-pairing.manifest.json](../../scripts/translation-pairing.manifest.json) under `excluded` carry no `.zh.md` or `.i18n.yaml` sibling.

Use `pnpm run verify:translation-pairing --list` to inspect pairing status across the repository, or pass specific pair paths (`pnpm run verify:translation-pairing docs/architecture.md`) to check targeted files during iteration.

## Scope and exclusions

**In scope**:

- Root human-facing project documents: `README.md`, `CONTRIBUTING.md`, and `SECURITY.md`.
- Every `README.md` across `packages/`, `apps/`, `examples/`, `scripts/`, `.github/`, `.agents/` (except explicit exclusions below), and `docs/`, plus `.github/WORKFLOWS.md`.
- Every authored Markdown document under `docs/` outside the explicit exclusions below.

**Excluded** (English-only or bilingual by construction; never paired with `.zh.md` or `.i18n.yaml`):

- `AGENTS.md`, `CLAUDE.md`, `docs/AGENTS.md`, `packages/AGENTS.md`, `.agents/rules/**`, `.agents/skills/**` — agent execution instructions, checklists, and templates maintained in English only.
- `CODE_OF_CONDUCT.md` — upstream Contributor Covenant text retained verbatim in English.
- `THIRD_PARTY_NOTICES.md` — machine-verified license notice table owned by `pnpm check:notices`.
- `docs/i18n/terminology.md` and `docs/i18n/style-samples.md` — bilingual reference tables by construction.
