# Adding a Package

English | [中文](adding-a-package.zh.md)

Every workspace package lives at `packages/<group>/<name>` as `@game-agent/<name>`, compiles from `src/` to `lib/` as a composite TypeScript project, and ships paired bilingual documentation.

## 1. Choose the package group and dependency direction

Pick an existing group under [`packages/README.md`](../../packages/README.md) whose layer rules permit your dependencies:

- Protocol and transport packages (`protocol`, `transport`) must not import cognition or kernel packages or vendor model SDKs directly.
- Cognition packages (`behavior-tree`, `decision`, `agent-runtime`) must never import Node.js I/O modules (`node:fs`, `node:net`, `node:http`, `node:child_process`, etc.); use injected ports instead.
- All cross-package imports must go through declared `exports` entrypoints and form an acyclic graph.

## 2. Create `package.json`, `tsconfig.json`, and `src/`

Create `packages/<group>/<name>/package.json` matching the workspace conventions (explicit three-target `exports` for `@game-agent/source`, `types`, and `default`):

```json
{
  "name": "@game-agent/example-pkg",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "license": "Apache-2.0",
  "exports": {
    ".": {
      "@game-agent/source": "./src/index.ts",
      "types": "./lib/index.d.ts",
      "default": "./lib/index.js"
    }
  },
  "dependencies": {
    "@game-agent/contracts": "workspace:*"
  }
}
```

Start every `.ts` file in `src/` with a header comment containing `Responsibilities:`, `Contracts:`, and `Constraints:` (`pnpm check:headers`), keep relative imports suffixed with explicit `.ts` extensions, and never leave `console.log`, `debugger`, `TODO`, `FIXME`, `XXX`, or `HACK` in source files.

## 3. Generate project references and check notices

After creating `package.json` or adding any workspace or third-party dependency, synchronize generated files:

```sh
pnpm sync:projects
```

If you added an approved third-party runtime dependency, update `THIRD_PARTY_NOTICES.md` with:

```sh
pnpm sync:notices
```

## 4. Author bilingual documentation and sync the group index

1. Create `README.md`, `README.zh.md`, and generate `README.i18n.yaml` inside `packages/<group>/<name>/`, choosing `kind: "package-library"`, `kind: "package-reference"`, or `kind: "package-bundle"` according to [`packages/AGENTS.md`](../../packages/AGENTS.md).
2. Add the new package row to `packages/<group>/README.md` and `packages/<group>/README.zh.md`.
3. Update `PACKAGE_LIBRARIES` or exemption lists in [`scripts/verify-doc-standard.ts`](../../scripts/verify-doc-standard.ts) if the new package is a plain library without a kernel plugin entry.
4. Generate or update `.i18n.yaml` sidecars for the edited pairs:

```sh
pnpm run verify:translation-pairing --write packages/<group>/<name>/README.md packages/<group>/README.md
```

## 5. Run all repository gates

Run targeted checks during iteration and finish with the full gate before requesting review:

```sh
pnpm test
pnpm check:docs
pnpm check
```
