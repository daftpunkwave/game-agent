# Development guide

English | [中文](development.zh.md)

This guide covers environment prerequisites, workspace setup, composite TypeScript compilation, Typert artifact generation, daily gate commands, and repository CI checks for **game-agent**.

## Prerequisites

- **Node.js**: `^24.22.3 || >=26.13.1`. `pnpm-workspace.yaml` sets `engineStrict: true`, so `pnpm install` refuses mismatched Node.js versions.
- **pnpm**: `pnpm@12.21.0` as pinned in root `package.json`. Run `corepack enable` if `pnpm` is not already available.
- **Git**: recommended 2.26+ for worktree workflows.

On Windows, keep the checkout, `pnpm install`, and build/test runs on the same filesystem (either native Windows NTFS or inside the Linux filesystem under WSL 2) rather than crossing `/mnt/c` boundaries.

## First-time setup

Install workspace dependencies from the repository root and run the full check suite:

```sh
pnpm install
pnpm check
```

If an existing offline store has all locked tarballs cached, `pnpm install --offline --frozen-lockfile` avoids network fetches when cache metadata is present; normal online installs verify the lockfile supply-chain policy via pnpm.

## Project layout and compilation

Every package under `packages/<group>/<name>` and every application under `apps/<name>` is a composite TypeScript project compiling `src/` into `lib/`:

- **Source condition vs. compiled output**: each `package.json` `exports` entry defines `@game-agent/source` (pointing to `./src/*.ts` for Vitest and Typert generation), `types` (`./lib/*.d.ts`), and `default` (`./lib/*.js`, used by Node.js at runtime).
- **Relative imports**: always write explicit `.ts` extensions in relative source imports (`export * from './types.ts'`); TypeScript rewrites them to `.js` in emitted `lib/` files.
- **Project references and compiler faces**: the root `tsconfig.json` is a file-less solution over two aggregates. `tsconfig.host.json` type-checks Host code, the Host tests, and `scripts/`; `tsconfig.client.json` type-checks browser code (over `tsconfig.base.client.json`, with the DOM library and React JSX) and every `*.client.*` test. They stay apart because both faces declare kernel `Context` services under the same keys with different types. A package with `src/client/` beside a Host plugin entry is Dual: its `tsconfig.json` references `tsconfig.host.json` (emitting to `lib/`) and `tsconfig.client.json` (emitting to `lib/client-face/`). A Client package that declares `gameAgent.client.platform: "node"` in `package.json` runs under Node.js, for example a terminal client of a running Host: it gets `tsconfig.base.client-node.json` (the Client base plus Node.js types) and ships its commands as `bin` entries, which Host code runs as child processes instead of importing them. `pnpm check:boundaries` rejects an import or project reference that crosses faces, and checks the `gameAgent.client` declaration. Whenever you add a package or change workspace dependencies in any `package.json`, regenerate all project files with:

```sh
pnpm sync:projects
```

- **Typert code generation**: `pnpm build` runs `pnpm generate:typert` (`node --conditions=@game-agent/source --import tsx/esm scripts/generate-typert.ts`) before `tsc -b tsconfig.json`. Packages declaring `./typert` (and `./remote` for `@Remote` methods) receive generated `lib/typert.host.*` and `lib/typert.remote-client.*` artifacts during this pass.

## Daily commands

| Command | Purpose |
|---|---|
| `pnpm build` | Generate Typert artifacts and run `tsc -b tsconfig.json` across both compiler faces: all packages, apps, tests, and scripts |
| `pnpm test` | Run Vitest suites against `@game-agent/source` (`src/`, no build required) |
| `pnpm check:boundaries` | Verify declared dependencies, runtime dependency usage, entry exports, acyclic graph, layer rules, cognition I/O restrictions, MCP confinement, Host/Client face separation, and `tsconfig.json` freshness |
| `pnpm check:headers` | Verify file headers (`Responsibilities`, `Contracts`, `Constraints` or configured exemptions) and ban `console.log`, `debugger`, and leftover task markers |
| `pnpm check:notices` | Verify `THIRD_PARTY_NOTICES.md` matches runtime third-party dependencies and `.github/dependency-review-config.yml` licenses (`pnpm sync:notices` updates the table) |
| `pnpm check:docs` | Run all bilingual pairing, line-wrap, link/anchor, wordcount budget, summary, and doc-standard gates |
| `pnpm check:smoke` | Import every compiled package entry under Node.js and run `apps/cli/lib/main.js help` |
| `pnpm check:static` | Run `check:boundaries`, `check:headers`, `check:notices`, and `check:docs`: platform-independent, no build required |
| `pnpm check:runtime` | Run `pnpm build`, `pnpm test`, and `check:smoke`: the platform-sensitive part |
| `pnpm check` | Run `check:static`, then `check:runtime` |
| `pnpm check:conventions` | Verify Conventional Commits and English-only rules across `origin/main..HEAD` |
| `pnpm game-agent <args...>` | Run the compiled CLI (`node apps/cli/lib/main.js`) after `pnpm build` |

## Documentation pairing workflow

Whenever you edit an English or Chinese paired document, update its counterpart in the same change and re-record the section-keyed sidecar:

```sh
pnpm run verify:translation-pairing --write <pair>
pnpm check:docs
```

Use `pnpm run verify:translation-pairing --list` to inspect pairing status across the corpus.

## CI workflows

Pull requests to `main` must pass the required checks of the workflows in [`.github/workflows/`](../.github/README.md): `hygiene`, `check (ubuntu-latest)`, `conventions`, and `dependency-review`. Pull requests run `check` on Linux only; Windows runs `pnpm check:runtime` after the merge, on every push to `main`. [Quality Gates](../.agents/rules/review/gates-and-triage.md#1-repository-defined-gates) owns the trigger rules, the documentation-only fast path, and what to do when `check` fails on `main`.
