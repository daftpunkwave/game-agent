# Repository Scripts & Gates (`scripts/`)

English | [中文](README.zh.md)

The `scripts/` directory contains the repository's build generators, TypeScript project synchronization, architectural boundary checkers, and bilingual documentation gates.

## Build and workspace gates

| Script | Command | Responsibility |
|---|---|---|
| [`generate-typert.ts`](generate-typert.ts) | `pnpm generate:typert` | Generates Typert host reflection and Remote client modules before `tsc -b` |
| [`sync-projects.ts`](sync-projects.ts) | `pnpm sync:projects` | Regenerates the root solution, the Host and Client aggregates, and each package's project files by compiler face; a Node-hosted Client package (`gameAgent.client.platform: "node"`) gets `tsconfig.base.client-node.json` (`--check` verifies freshness) |
| [`check-boundaries.ts`](check-boundaries.ts) | `pnpm check:boundaries` | Checks declared dependencies, unused runtime deps, entry exports, acyclic graph, layer rules, cognition I/O restrictions, MCP SDK confinement, and, through [`compiler-faces.ts`](compiler-faces.ts), Host/Client face separation and the `gameAgent.client` declaration rules |
| [`check-headers.ts`](check-headers.ts) | `pnpm check:headers` | Enforces source file headers (`Responsibilities`, `Contracts`, `Constraints` or package exceptions) and bans leftover markers and `console.log` |
| [`check-notices.ts`](check-notices.ts) | `pnpm check:notices` | Verifies [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) against runtime dependencies and allowed licenses (`--write` via `pnpm sync:notices`) |
| [`check-smoke.ts`](check-smoke.ts) | `pnpm check:smoke` | Imports every compiled runtime package entry under Node.js, runs every package `bin` with `--help`, and runs `apps/cli/lib/main.js help` |
| [`check-conventions.ts`](check-conventions.ts) | `pnpm check:conventions` | Verifies Conventional Commits and English-only rules on commit messages, PR titles, and PR descriptions |
| [`test-setup.ts`](test-setup.ts) | Vitest `setupFiles` | Clears ambient proxy environment variables before test modules load |

## Documentation gates

| Script | Command | Responsibility |
|---|---|---|
| [`check-docs.ts`](check-docs.ts) | `pnpm check:docs` | Runs all six documentation gates below in sequence |
| [`verify-translation-pairing.ts`](verify-translation-pairing.ts) | `pnpm run verify:translation-pairing` | Enforces complete `.md` / `.zh.md` / `.i18n.yaml` triplets, switchers, structural parity, and section hashes (`--list`, `--write`) |
| [`verify-md-wrap.ts`](verify-md-wrap.ts) | `pnpm run verify:md-wrap` | Rejects multi-line hard-wrapped prose paragraphs in authored Markdown |
| [`verify-md-links.ts`](verify-md-links.ts) | `pnpm run verify:md-links` | Checks that all relative Markdown links, images, and `#fragment` anchors resolve |
| [`verify-doc-budgets.ts`](verify-doc-budgets.ts) | `pnpm run verify:doc-budgets` | Enforces `wc -w` wordcount ceilings declared in [`doc-budgets.manifest.json`](doc-budgets.manifest.json) |
| [`verify-package-readme-summaries.ts`](verify-package-readme-summaries.ts) | `pnpm run verify:package-readme-summaries` | Enforces the 100-word `## Summary` cap on English package and group READMEs |
| [`verify-doc-standard.ts`](verify-doc-standard.ts) | `pnpm run verify:doc-standard` | Verifies package/group/directory README coverage, frontmatter `kind`/`description`, and canonical template sections |

Shared helpers live in [`markdown-parser.ts`](markdown-parser.ts), [`doc-corpus.ts`](doc-corpus.ts), and [`translation-pairing.ts`](translation-pairing.ts), with pairing exclusions in [`translation-pairing.manifest.json`](translation-pairing.manifest.json).
