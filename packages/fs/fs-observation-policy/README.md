---
description: "Event-only fs-observation-policy plugin enforcing per-session read-before-edit, absence-checked creates, and stale-version guards via fs/* events."
kind: "package-reference"
---

# @game-agent/fs-observation-policy

English | [中文](README.zh.md)

## Summary

`@game-agent/fs-observation-policy` is an event-only kernel plugin (`inject = []`) that enforces read-before-edit and no-clobber write policies over `ctx.fs` without registering a service. It listens to `fs/observed` events to track each session's observed presence (`FsVersion`) or confirmed absence per `targetKey`, and handles the single-slot waterfalls `fs/write-intent`, `fs/edit-intent`, and `fs/delete-intent`. Unseen edits or deletes reject with `FS_NOT_OBSERVED`, confirmed-absent edits reject with `FS_NOT_FOUND`, and unseen writes force `createIfAbsent`. `@game-agent/base` mounts it `disabled: true` by default.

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

Enable `@game-agent/fs-observation-policy` in a profile when tools over `ctx.fs` must require a prior observation before overwriting, editing, or deleting files.

### When to choose it

Choose `@game-agent/fs-observation-policy` when an agent session should never overwrite an unread existing file or edit/delete a file before reading or creating it in the same session. Omit or disable it (as `@game-agent/base` does by default) when the deployment allows direct unguarded mutations.

### Minimal configuration

This plugin defines no `Config` schema; enable its `@game-agent/base` row or insert it into `game-agent.patch.yml`:

```yaml
- id: fs-observation-policy
  name: '@game-agent/fs-observation-policy'
  disabled: false
```

See [`src/index.ts`](src/index.ts) and [`src/types.ts`](src/types.ts) for `ObservedStateGate` and `FsObservationActor`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Weak session-scoped state**: `ObservedStateGate` stores `WeakMap<object, Map<string, FsObservation>>` keyed by `actor?.agent?.session` and `target.targetKey`, so collected sessions free memory automatically and `ctx.effect` teardown clears state on HMR reload.
- **Single-slot waterfall ownership**: Listeners for `fs/write-intent`, `fs/edit-intent`, and `fs/delete-intent` do not call `next()` and wrap synchronous logic in `Promise.resolve().then(...)` so errors reject cleanly. Unseen or absent writes yield `{ kind: 'createIfAbsent' }`, present writes yield `{ kind: 'replaceIfVersion', version }`, and edits/deletes require a `'present'` observation.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `ObservedStateGate`, `name`, and `apply()` registering the four `fs/*` event listeners |
| [`src/types.ts`](src/types.ts) | Minimal `FsObservationActor` structural type narrowing `actor?.agent?.session` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Filesystem Group Overview](../README.md) — compares `fs-observation-policy` with `ctx.fs` providers and tools.
- [`@game-agent/fs`](../fs/README.md) — declares the `fs/*` events and `FS_NOT_OBSERVED` / `FS_STALE_VERSION` error codes.
- [`@game-agent/tool-fs`](../tool-fs/README.md) — emits `fs/observed` and dispatches `fs/*-intent` waterfalls on reads and mutations.
- [`@game-agent/tool-str-replace-editor`](../tool-str-replace-editor/README.md) — integrates with `fs/observed`, `fs/write-intent`, and `fs/edit-intent`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-fs` and `@game-agent/tool-str-replace-editor`: when enabled, unseen overwrites, unseen edits/deletes, and stale edits fail with remediated `FS_NOT_OBSERVED`, `FS_NOT_FOUND`, or `FS_STALE_VERSION` errors instructing the model to read the file first.

#### KV Cache effect

None directly; `@game-agent/fs-observation-policy` registers no system prompts or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts):

- Disabled by default in `@game-agent/base` (`disabled: true`), so profiles must explicitly set `disabled: false` to enforce read-before-edit guards.
- Observation state is held only in memory (`WeakMap` per `Session` instance) and is not persisted across process restarts or reloaded session replays unless files are re-read.
- Owner derivation reads `actor?.agent?.session`; direct agentless tool calls resolve `owner` to `undefined` and therefore fail `editIntent` / `deleteIntent` with `FS_NOT_OBSERVED` and always pass `createIfAbsent` for writes.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
