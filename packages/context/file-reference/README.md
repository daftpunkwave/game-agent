---
description: "Abstract ctx.fileReferences Service Definition, shared @file completion grammar, and FILE_REFERENCE_PROMPT model guidance."
kind: "package-reference"
---

# @game-agent/file-reference

English | [中文](README.zh.md)

## Summary

`@game-agent/file-reference` defines the `FileReferenceService` seam (`ctx.fileReferences`), the browser-safe `@file` token grammar (`activeAtToken`, `formatFileMention`), and the `FILE_REFERENCE_PROMPT` guidance string. UI surfaces parse `@path` or `@"path with spaces` editor tokens with the grammar, request path-only candidates through `ctx.fileReferences.list()`, and insert mentions without pulling host filesystem code into browser bundles. Mount a provider such as `@game-agent/file-reference-local` to supply `ctx.fileReferences`. Mentions stay ordinary prompt text; file contents are never inlined automatically.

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

Import `@game-agent/file-reference/grammar` and `./types` in client editors, or subclass `FileReferenceService` to provide `ctx.fileReferences`.

### When to choose it

Depend on `@game-agent/file-reference` when building a host or client UI that parses `@` file completions, or when implementing a custom `FileReferenceService` provider (for example over a remote workspace). Profile deployments mount `@game-agent/file-reference-local` rather than this abstract seam alone.

### Minimal configuration

`@game-agent/file-reference` exports an abstract `Service` subclass (`super(ctx, 'fileReferences')`) with no plugin `Config`, plus standalone grammar helpers (`./grammar`) and types (`./types`):

```ts
import { activeAtToken, formatFileMention } from '@game-agent/file-reference/grammar'

const token = activeAtToken('check @"src/my ', 15)
const inserted = formatFileMention({ path: 'src/my file.ts', kind: 'file' }, token?.quoted ?? false)
```

See [`src/index.ts`](src/index.ts), [`src/grammar.ts`](src/grammar.ts), and [`src/types.ts`](src/types.ts) for `FileReferenceService`, `FILE_REFERENCE_PROMPT`, `ActiveAtToken`, and `FileReferenceCandidate`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The package separates kernel service registration from browser-safe `@` token parsing so host controllers and web or terminal clients share one mention grammar.

### Design concept

- **Path-only service contract**: `FileReferenceService` declares one cancellable method `list(agent, query, signal)` returning `FileReferenceCandidate[]` (`{ path, kind: 'file' | 'directory' }`).
- **Quoted and plain mention grammar**: [`src/grammar.ts`](src/grammar.ts) matches `@` only at line start or after whitespace (ignoring `@` inside email addresses), preserves open quotes `@"dir/` when formatting directory completions so users can keep descending, and returns `undefined` for paths containing control characters or `"`.
- **Shared model guidance**: `FILE_REFERENCE_PROMPT` defines how the model should interpret `@`-prefixed tokens, trailing slashes, and quoted paths without claiming file contents before calling `read`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `FileReferenceService` abstract class, `Context['fileReferences']` augmentation, and `FILE_REFERENCE_PROMPT` |
| [`src/grammar.ts`](src/grammar.ts) | Browser-safe `./grammar` entry (`activeAtToken`, `formatFileMention`) |
| [`src/types.ts`](src/types.ts) | Pure type-only `./types` entry (`ActiveAtToken`, `FileReferenceCandidate`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Context Group Overview](../README.md) — compares context injectors and file/session reference services.
- [`@game-agent/file-reference-local`](../file-reference-local/README.md) — local-filesystem `FileReferenceService` provider mounting `FILE_REFERENCE_PROMPT`.
- [`@game-agent/api-session-controller`](../../api/session-controller/README.md) — exposes `ctx.fileReferences` over the `fileReferences` Remote namespace.

-----

<a id="model-experience"></a>
## Model Experience

### FILE_REFERENCE_PROMPT

#### What the model sees

When a provider (such as `@game-agent/file-reference-local`) injects `FILE_REFERENCE_PROMPT` alongside the `read` tool, the model sees guidance stating that `@`-prefixed tokens are user-referenced paths (relative to workspace root or absolute host paths), trailing slashes denote directories to list, files require `read` before making content claims, and `@"..."` quotes paths containing spaces.

#### Token effect

The guidance text is one fixed ~65-token paragraph; `@` completion candidates themselves enter prompts only when a user inserts a chosen path string.

#### KV Cache effect

`FILE_REFERENCE_PROMPT` is a compile-time constant string, so providers mounting it in a static system-prompt section preserve prompt prefix caching.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/grammar.ts`](src/grammar.ts):

- Defines only the abstract `FileReferenceService` seam and grammar helpers; `@game-agent/file-reference-local` or another provider must be mounted to supply `ctx.fileReferences` at runtime.
- `formatFileMention()` returns `undefined` for paths containing ASCII/C1 control characters or literal double quotes (`"`).
- References remain plain path text in prompts; `@file` mentions do not automatically attach or inline file contents.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
