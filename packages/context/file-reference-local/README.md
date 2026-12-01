---
description: "Local-filesystem ctx.fileReferences provider maintaining bounded workspace path fuzzy search indexes per agent."
kind: "package-reference"
---

# @game-agent/file-reference-local

English | [中文](README.zh.md)

## Summary

`@game-agent/file-reference-local` implements the [`ctx.fileReferences`](../file-reference/README.md) seam over local agent working directories (`@game-agent/working-directory`). It indexes workspace file and directory paths within configurable bounds (`maxEntries`, `maxResults`, `excludedDirectories`), returning ranked `@file` completion candidates without reading file contents during discovery.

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

### When to choose it

Choose `@game-agent/file-reference-local` whenever hosting interactive terminals or web UIs over local workspaces that need `@file` path autocomplete. Pair it with `@game-agent/file-reference` and `@game-agent/working-directory`.

### Minimal configuration

`@game-agent/file-reference-local` exports `LocalFileReferenceService` as default (`inject = ['agents', 'workingDirectory']`) with optional `Config` overrides defined in [`src/index.ts`](src/index.ts) and [`src/search.ts`](src/search.ts):

```yaml
- id: file-reference-local
  name: '@game-agent/file-reference-local'
  config:
    maxResults: 20
    maxEntries: 10000
```

| Field | Default | Purpose |
|---|---|---|
| `maxResults` | `DEFAULT_FILE_SEARCH_MAX_RESULTS` | Maximum ranked candidates returned for one query (positive safe integer) |
| `maxEntries` | `DEFAULT_FILE_SEARCH_MAX_ENTRIES` | Maximum indexed files and directories per agent workspace |
| `excludedDirectories` | `DEFAULT_FILE_SEARCH_EXCLUDED_DIRECTORIES` | Directory basenames skipped during workspace indexing |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

For each active agent, `LocalFileReferenceService` lazily constructs a `WorkspaceFileSearch` bound to that agent's resolved working directory, validates configuration eagerly at plugin load (`validateConfig`), and ranks candidate paths strictly by path metadata. File contents remain untouched during autocomplete so actual reads pass later through `ctx.fs` / model read tools.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `LocalFileReferenceService` plugin managing per-agent search indexes and prompt fibers |
| [`src/search.ts`](src/search.ts) | `WorkspaceFileSearch` bounded local traversal, exclusion rules, and path ranking |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`context/`](../README.md) — group overview of context providers.
- [`@game-agent/file-reference`](../file-reference/README.md) — `ctx.fileReferences` service contract and `@file` token grammar.
- [`@game-agent/working-directory`](../../session/working-directory/README.md) — per-session workspace root resolution.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@file` mention strings inserted into user prompts by hosts; the indexer itself never inspects file contents or contributes system prompt text.

#### KV Cache effect

Search candidates stay outside the prompt until explicitly chosen by a user, leaving system prefixes and existing KV Cache entries untouched.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Indexing bounds prioritize fast interactive completion over exhaustive multi-repo scans:

- Workspaces larger than `maxEntries` truncate discovery once the entry cap is reached, and basenames in `excludedDirectories` are never traversed.
- Only indexes local paths reachable via `node:fs/promises` under the agent's `workingDirectory`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
