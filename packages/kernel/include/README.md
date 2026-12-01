---
description: "YAML/JSON configuration include plugin (@game-agent/kernel-include): loads nested entry trees from files, applies ordered patches, evaluates !!js expressions, and commits edits back safely."
kind: "package-reference"
---

# @game-agent/kernel-include

English | [中文](README.zh.md)

## Summary

`@game-agent/kernel-include` provides the `Include` `EntryTree` plugin for loading, patching, and persisting external YAML or JSON plugin configuration files under `@game-agent/kernel-loader`. It reads `.yaml`, `.yml`, or `.json` files in Include's YAML 1.2 dialect (including `!!js` expression nodes), merges ordered `patches` (`before`, `after`, `replace`, `merge`, `delete`, `insert`), and reconciles runtime config saves back to the source file via conflict-aware journaling and atomic temp-file renames. Choose this package whenever profiles compose base files with overlay patches or edit configurations on disk.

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

Mount `@game-agent/kernel-include` in a loader configuration entry to mount an external YAML/JSON entry list (with optional overlay patches) at a child `baseUrl`.

### When to choose it

Choose `@game-agent/kernel-include` when entries live in external `.yaml`, `.yml`, or `.json` files, when composing bundles via `patches`, or when programmatic config commits should round-trip cleanly back to disk. For inline entry groups with no file backing, use [`@game-agent/kernel-group`](../group/README.md).

### Minimal configuration

Mount `@game-agent/kernel-include` in Kernel YAML pointing at a `.yaml`, `.yml`, or `.json` file:

```yaml
- id: include-base
  name: '@game-agent/kernel-include'
  config:
    path: './base.yml'
    patches: []
```

| Field | Type | Default | Description |
|---|---|---|---|
| `path` | `string` | Required | Path to `.yaml`, `.yml`, or `.json` config file resolved against `ctx.baseUrl` (supports Windows drive letters) |
| `initial` | `any[]` | `undefined` | Fallback entries written to `path` only when the target file does not exist (`ENOENT`) |
| `patches` | `PatchOptions[]` | `undefined` | Ordered patch operations applied on top of the loaded file entries |
| `enableLogs` | `boolean` | Inherited | Overrides `EntryTree.enableLogs` for entries owned by this included tree |

See [`src/index.ts`](src/index.ts) for `Include`, `parseEntryYaml()`, `stringifyEntryYaml()`, and `applyEntryPatches()`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how YAML parsing, patch routing, journaling, and atomic writes work; configuration is covered in [Use this package](#use-this-package).

### Design concept

`Include` extends `EntryTree`, sets `static readonly [EntryGroup.key] = true`, and binds `ctx.baseUrl` to the included file's directory. `parseEntryYaml()` parses YAML 1.2 under the core schema plus a custom `!!js` `ScalarTag` (`{ __jsExpr: source }`), validating unresolved aliases and recording line locations via `LineCounter`. When `patches` are supplied, `applyPatches()` builds a `PatchIndex` tracking which entries came from the base file vs patches; runtime `EntryTree.commit()` mutations record a `Journal`, `routeJournal()` updates only entries owned by the included file, and `reconcile()` merges concurrent disk edits before writing atomically with bounded Windows rename retries (`EACCES`/`EPERM`/`EBUSY`). `refresh()` reloads external disk changes while reporting `ConfigFileError` (`read`/`parse`/`validate`) without dropping the running tree.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `Include` service, `parseEntryYaml()`, `stringifyEntryYaml()`, `entryYamlErrorPosition()`, and `ConfigFileError` |
| [`src/patch.ts`](src/patch.ts) | `PatchOptions`, `PatchResult`, `applyPatches()`, and `routeJournal()` |
| [`src/journal.ts`](src/journal.ts) | `Journal`, `diffOptions()`, `mergeRecords()`, `applyJournal()`, and `reconcile()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/kernel/`](../README.md) — group overview of the kernel family.
- [`@game-agent/kernel-loader`](../loader/README.md) — `EntryTree` and `Loader` host runtime driving `Include`.
- [`@game-agent/kernel-group`](../group/README.md) — inline group alternative with no external file backing.
- [`@game-agent/kernel-hmr`](../hmr/README.md) — detects edits on included config files and triggers `include.refresh()`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/kernel-include` manages YAML/JSON plugin configuration files and contributes no LLM prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/kernel-include` produces no model-facing prompt sections or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the YAML dialect and patch-routing model:

- **Restricted file extensions**: `Include` accepts only `.json`, `.yaml`, and `.yml` extensions, throwing an error for any other extension.
- **No YAML anchors/aliases in serialized output**: `stringifyEntryYaml()` disables anchors and aliases (`aliasDuplicateObjects: false`), writing repeated structures in full, and `parseEntryYaml()` rejects aliases placed before their anchor.
- **Patched-only entries do not write back to the included file**: `routeJournal()` only persists mutations to entries owned by the included file, leaving entries injected purely by `patches` unpersisted on disk.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
