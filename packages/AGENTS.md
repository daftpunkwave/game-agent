# AGENTS.md — Workspace Packages

These package-specific rules supplement root [AGENTS.md](../AGENTS.md) and [.agents/rules/](../.agents/rules/README.md).

## Package organization and boundaries

- Workspace packages live at `packages/<group>/<name>` under `@game-agent/<name>`; `packages/README.md` maps all 40 groups.
- `pnpm check:boundaries` enforces declared dependencies, runtime declaration usage in `src/`, imports through declared `exports`, an acyclic package graph, layer rules for `LAYERED_PACKAGES`, no Node I/O in cognition packages (`behavior-tree`, `decision`, `agent-runtime`), and `@modelcontextprotocol/*` confinement to `transport` and the `mcp` capability group.
- Every package is a composite TypeScript project compiled from `src/` to `lib/`; after adding a package or changing workspace dependencies, run `pnpm sync:projects`.
- Host and Client code type-check in separate programs (`tsconfig.host.json`, `tsconfig.client.json`) because both declare kernel `Context` services under the same keys. Browser code lives in `src/client/` (or in a Client-only package of the `client` group), Client tests are named `*.client.*`, and a Client test that needs a real Host spawns it (for example `packages/api/remote-gateway/tests/token-host.host.ts`) instead of importing Host plugins. `pnpm check:boundaries` names the import or reference that crosses faces.
- Use explicit `.ts` extensions in relative imports (`export * from './types.ts'`); the compiler rewrites them to `.js` in `lib/`.
- Packages exporting `./typert` (and `./remote`) generate those artifacts via `pnpm generate:typert` before `tsc -b` runs.

## Code and test conventions

- **Plugin exports**: kernel service plugins default-export their service class (or export it explicitly when re-exported by a host entry); function plugins named-export `name`, `inject`, `Config`, and `apply` without a default export.
- **Optional kernel services**: use `ctx.get(name)` rather than relying on `ctx.<name>` when the service is optional; reserve `ctx.<name>` for declared `inject` dependencies.
- **Registrations are effects**: register listeners, timers, tools, and contributions through `ctx.effect()` or `ctx.on()` so fiber disposal cleanly unwinds every resource.
- **File headers**: follow `scripts/check-headers.ts` (`Responsibilities:`, `Contracts:`, `Constraints:` by default; TSDoc module comment for listed `TSDOC_HEADER_PREFIXES`; export-level TSDoc for `packages/kernel/`).
- **Tests**: place tests under `tests/` at the package root, never under `src/`. Keep `src/types.ts` free of runtime code.

## Package README contracts

- Every group directory (`packages/<group>/`) and every package directory (`packages/<group>/<name>/`) must maintain an aligned bilingual README triplet (`README.md`, `README.zh.md`, `README.i18n.yaml`) conforming to [.agents/skills/doc-writing/SKILL.md](../.agents/skills/doc-writing/SKILL.md).
- Frontmatter must define `description` and `kind` (`package-group`, `package-reference`, `package-library`, or `package-bundle`) matching the package's actual repository position and entry exports.
- Every English package README `## Summary` must describe reader-visible capability in 3 to 5 sentences within 100 words (`pnpm run verify:package-readme-summaries`).
- Every package README (`package-reference`, `package-library`, `package-bundle`) must include `## Model Experience` and `## Known Limitations and Deferred Work` in their gate-verified forms (`pnpm run verify:doc-standard`), plus a final folded `### Dev Note` (or `None.` when empty).
- Update package READMEs in the same change as behavior, configuration, exports, or limitations.
