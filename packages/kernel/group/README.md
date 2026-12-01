---
description: "Loader group plugin (@game-agent/kernel-group): mounts a nested list of plugin entries under a parent loader group."
kind: "package-reference"
---

# @game-agent/kernel-group

English | [中文](README.zh.md)

## Summary

`@game-agent/kernel-group` exports the `Group` plugin from `@game-agent/kernel-loader` so declarative configuration trees can group related plugin entries under one node. A group entry holds an array of child `EntryOptions` in its `config`, manages their creation, updates, and disposal together, and can be disabled or isolated as a single unit. Choose this package whenever a loader configuration needs nested inline plugin groups rather than separate files. It depends on `@game-agent/kernel-loader` and creates no standalone `ctx` service property.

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

Reference `@game-agent/kernel-group` in a loader configuration entry with `group: true` (or mount `Group` directly) to host a nested list of plugin entries.

### When to choose it

Choose `@game-agent/kernel-group` when grouping plugins inline inside one configuration tree so they share an enable/disable switch or isolation boundary. Use [`@game-agent/kernel-include`](../include/README.md) instead when the nested entries live in an external YAML or JSON file.

### Minimal configuration

Declare a group entry in Kernel YAML with child entries under `config`:

```yaml
- id: tools-group
  name: '@game-agent/kernel-group'
  group: true
  config:
    - id: timer
      name: '@game-agent/kernel-timer'
```

See [`src/index.ts`](src/index.ts) and [`EntryGroup` / `Group`](../loader/src/config/group.ts) for implementation details.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how `Group` delegates to `EntryGroup`; configuration usage is covered in [Use this package](#use-this-package).

### Design concept

`src/index.ts` re-exports `Group` from `@game-agent/kernel-loader` as its default plugin export. `Group` extends `EntryGroup`, marks `static readonly [EntryGroup.key] = true` so `Loader` skips expression interpolation on child configs until each child evaluates under its own injections, sets `ctx.fiber.entry.subgroup`, subscribes to `internal/update` to reconcile child entries by `id`, and removes all child entries on fiber disposal (`stop()`).

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Re-exports `Group` from `@game-agent/kernel-loader` as default export |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/kernel/`](../README.md) — group overview of the kernel family.
- [`@game-agent/kernel-loader`](../loader/README.md) — defines `Group`, `EntryGroup`, `EntryTree`, and `EntryOptions`.
- [`@game-agent/kernel-include`](../include/README.md) — file-backed `EntryTree` alternative for nested configurations.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/kernel-group` only organizes loader configuration entries and contributes no model prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/kernel-group` introduces no prompt text or tool definitions.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect `Group`'s thin delegation to `@game-agent/kernel-loader`:

- **Requires `@game-agent/kernel-loader` entry context**: `Group` reads `ctx.fiber.entry!.parent.tree` in its constructor and cannot be instantiated outside a loader-managed `Entry` fiber.
- **No external file backing**: Child entries are stored inline in the parent entry's `config` array; file-backed groups require `@game-agent/kernel-include`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
