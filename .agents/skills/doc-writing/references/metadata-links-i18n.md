# Metadata, links, and bilingual pairs

## Summary

README metadata is a retrieval and template-selection interface, not a miniature report or advertisement. The `kind` field selects one README template in this skill and maps to the document standard; frontmatter omits fields that filename conventions or package manifests already own. Bilingual pages keep equal authority, one-to-one structure, and aligned heading sections tracked by `*.i18n.yaml` sidecars. Repository links stay renderer-valid relative URLs verified by `verify-md-links`.

## Table of Contents

- [README metadata](#readme-metadata)
- [The kind system](#the-kind-system)
- [Description quality](#description-quality)
- [Repository links and path mentions](#repository-links-and-path-mentions)
- [Bilingual line alignment](#bilingual-line-alignment)
- [Bilingual consistency records](#bilingual-consistency-records)
- [Dev Note](#dev-note)

## README metadata

Start every package and group README under `packages/` with YAML frontmatter containing `description` and `kind`:

```yaml
---
description: "Example capability for users and maintainers choosing, configuring, or debugging the package."
kind: "package-reference"
---
```

Do not add redundant keys such as `name`, `audience`, `tags`, or `i18n`: `package.json` and the H1 heading own the name, reader progression expresses the audience, and the sibling `.zh.md` / `.i18n.yaml` files own translation pairing.

## The kind system

Derive package README kinds mechanically in this order:

1. `packages/README.md` or `packages/<group>/README.md` → `package-group`.
2. `package.json` declares `gameAgent.bundle.patch` → `package-bundle`.
3. Package exports an `apply` plugin, default service export, or kernel `Service` subclass → `package-reference`.
4. Plain module or type library without a plugin entry → `package-library`.

| `kind` | Repository position | Template | Standard |
|---|---|---|---|
| `package-group` | `packages/README.md`, `packages/<group>/README.md` | [package-group.md](../templates/package-group.md) | Orient the family, list direct packages, link owning documentation |
| `package-reference` | `packages/<group>/<pkg>/README.md` with a plugin entry | [package-reference.md](../templates/package-reference.md) | Configuration/mount usage, folded internals, Model Experience, Known Limitations |
| `package-library` | `packages/<group>/<pkg>/README.md` with a plain module entry | [package-library.md](../templates/package-library.md) | Consumer entry points and contracts; no profile or YAML mount instructions |
| `package-bundle` | `packages/<group>/<pkg>/README.md` declaring `gameAgent.bundle.patch` | [package-bundle.md](../templates/package-bundle.md) | Profile bundle composition, provided rows, override rules |

## Description quality

Write each `description` in one or two concrete sentences naming what the package covers and when a reader should open it, using searchable domain terms without hype or history.

## Repository links and path mentions

Use relative Markdown links so GitHub and local editors resolve every target and `#fragment` anchor. On the English side of a paired document, link `.md` targets; on the Chinese side, link `.zh.md` targets when the target belongs to the active bilingual corpus, and keep `.md` otherwise.

## Bilingual line alignment

Keep English and Simplified Chinese equally authoritative. Match frontmatter keys and order, headings, blank lines, list kinds and item counts, table rows and columns, verbatim fenced code blocks, and semantic link targets one to one. Translate prose naturally within a single physical line per paragraph (`verify-md-wrap`). Reposition first-use terminology glosses on the Chinese side without altering structure.

## Bilingual consistency records

Maintain a sibling `foo.i18n.yaml` sidecar for every bilingual pair. It records a 16-hex-character SHA-256 prefix for each heading section containing language-specific content outside fenced code blocks, so edits to independent sections merge cleanly in Git. Re-record after editing either side with `pnpm run verify:translation-pairing --write <pair>`.

## Dev Note

None.
