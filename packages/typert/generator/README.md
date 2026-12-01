---
description: "TypeScript AST analyzer, compiler-independent TypeGraph model, and artifact emitter generating ./typert and ./remote files."
kind: "package-library"
---

# @game-agent/typert-generator

English | [中文](README.zh.md)

## Summary

`@game-agent/typert-generator` analyzes TypeScript workspace packages from source and emits package-local Typert reflection, Zod schemas, JSON Schema tool projections, and typed `@Remote` client bindings before compilation. During `pnpm build`, `scripts/generate-typert.ts` invokes `WorkspaceTypertGenerator` to produce `lib/typert.host.{js,d.ts}` (and `lib/typert.remote-client.{js,d.ts,d.ts.map}` for Remote owners) for packages declaring `./typert` exports. Analysis stays isolated behind a compiler-independent `TypeGraph`, failing loudly if a face program resolves compiled `lib/` outputs instead of source.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Import `@game-agent/typert-generator` in build tooling or generator tests that inspect workspace packages, extract `WorkspaceModel` graphs, or emit `lib/typert.*` artifacts.

### When to choose it

`scripts/generate-typert.ts` and Typert toolchain tests call `@game-agent/typert-generator` directly because it requires the `typescript` compiler API; runtime kernel plugins and browser clients never depend on it and instead consume generated artifacts or `@game-agent/typert-protocol`.

### Entry point

Run discovery and generation across a workspace root with `WorkspaceTypertGenerator` and `writeWorkspaceArtifacts` from [`src/index.ts`](src/index.ts):

```ts
import { WorkspaceTypertGenerator, writeWorkspaceArtifacts } from '@game-agent/typert-generator'

const generator = new WorkspaceTypertGenerator(process.cwd(), {
  hostConfig: 'tsconfig.json',
  rejectBuildOutputs: true,
  checkPackageFiles: false,
})
const artifacts = generator.generateContributors(['host'])
writeWorkspaceArtifacts(process.cwd(), artifacts)
```

Invalid exports, missing annotations, unresolved workspace imports, or `lib/` reads throw `TypertAnalysisError`; unsupported schema projections throw `ToolSchemaError` (recorded as `jsonSchemaError` on generated codecs); emit inconsistencies throw `TypertEmitError` or `TypeGraphRenderError`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains the two-stage pipeline separating TypeScript extraction from model-driven emission; build entry points are covered in [Use this package](#use-this-package).

### Design concept

`WorkspaceAnalyzer` reads `tsconfig.host.json` / `tsconfig.client.json` aggregate references (skipping `vendor` and `packages/kernel` except for source-declaration indexing), optionally validates with `findBuildOutputLoads` and `findUnresolvedWorkspaceImports` so clean and compiled trees analyze identically, and extracts a compiler-independent `WorkspaceModel` and `TypeGraph` (`src/model.ts`). `TypeGraphRenderer` traverses that graph without touching `ts.Node` or `ts.Type`, while `FaceModelEmitter` outputs JS/DTS modules, VLQ source maps (`@jridgewell/gen-mapping`) pointing Remote declarations back to host source lines, and lossless JSON Schema tool projections via `projectToolSchema` (`src/tool-schema.ts`). `WorkspaceTypertGenerator` checks each contributor's `./typert` / `./remote` `exports` entries, and `writePackageArtifacts` writes files into `<packageDir>/lib/` while removing stale `typert.remote-client.*` files when Remote methods are dropped.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public API exports for analyzer, emitter, renderer, workspace generator, and model types |
| [`src/workspace.ts`](src/workspace.ts) | `WorkspaceTypertGenerator`, `findWorkspaceRoot`, `hasTypertExport`, and manifest `exports` checks |
| [`src/analyzer.ts`](src/analyzer.ts) | `WorkspaceAnalyzer`, `WorkspaceCaches`, `TypertAnalysisError`, and TypeScript AST/checker extraction |
| [`src/build-output-guard.ts`](src/build-output-guard.ts) | `findBuildOutputLoads` and `findUnresolvedWorkspaceImports` source-only guards |
| [`src/model.ts`](src/model.ts) | Compiler-independent `WorkspaceModel`, `FaceModel`, `TypeGraph`, and `childTypeNodeIds` |
| [`src/renderer.ts`](src/renderer.ts) | `TypeGraphRenderer` and `TypeGraphRenderError` |
| [`src/emitter.ts`](src/emitter.ts) | `FaceModelEmitter`, `TypertEmitError`, and JS/DTS/sourcemap emission |
| [`src/tool-schema.ts`](src/tool-schema.ts) | `projectToolSchema` and `ToolSchemaError` for `@game-agent/tools` JSON Schema subsets |
| [`src/artifact-files.ts`](src/artifact-files.ts) | `writePackageArtifacts` and `writeWorkspaceArtifacts` writing `<packageDir>/lib/` outputs |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [typert/ package group](../README.md) — overview of the Typert protocol, generator, registry, and loader.
- [Development guide](../../../docs/development.md) — how `pnpm generate:typert` runs ahead of `tsc -b` during `pnpm build`.
- [@game-agent/typert-protocol](../protocol/README.md) — target runtime contracts emitted for `./remote` consumers.
- [@game-agent/typert-loader](../loader/README.md) — host loader mounting generated `./typert` manifests at runtime.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through build-time code generation: `@game-agent/typert-generator` embeds lossless JSON Schema projections (`projectToolSchema`) onto generated codecs that consumer tools may forward to models, while registering no tools or prompts itself.

#### KV Cache effect

This build-time library never runs inside an agent loop or alters live requests, though deterministic generated `jsonSchema` shapes keep downstream Remote-backed tool schemas stable across builds.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Current implementation limits verified from source and tests:

- `projectToolSchema` rejects recursive non-`JsonValue` types, `bigint`, generic type references, inherited `extends` clauses, dynamic computed keys, and overlapping union branches lacking a literal discriminator by raising `ToolSchemaError` (leaving `jsonSchema` absent on the codec).
- `writePackageArtifacts` writes output files sequentially under `<packageDir>/lib/`, so a mid-pass I/O failure leaves earlier files replaced while later artifacts remain untouched.
- `rejectBuildOutputs: true` requires workspace dependencies to resolve strictly to TypeScript source files during analysis, rejecting any face program that resolves compiled `lib/` artifacts.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
