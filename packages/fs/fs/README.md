---
description: "Abstract ctx.fs FileSystem Service Definition, opaque target and version tokens, fs/* observation events, and FsError codes."
kind: "package-reference"
---

# @game-agent/fs

English | [中文](README.zh.md)

## Summary

`@game-agent/fs` defines the abstract `FileSystem` kernel service (`ctx.fs`), decoupling filesystem tools and observation policies from concrete storage providers. It specifies target resolution (`resolve`, `lstat`, `stat`), text and byte reads (`readText`, `streamText`, `readBytes`, `readByteRange`), directory listings (`listDir`), atomic mutations (`writeText`, `editText`, `patchText`, `deleteFile`, `moveFile`), optional `watch()`, `fs/*` kernel events, and `FS_ERROR_CODES`. Mount a concrete provider such as `@game-agent/fs-local` or `@game-agent/fs-sandbox` to supply `ctx.fs` at runtime.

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

Depend on `@game-agent/fs` when implementing a `FileSystem` provider, calling `ctx.fs` from tools, or listening to `fs/*` observation and intent events.

### When to choose it

Use `@game-agent/fs` as the shared contract boundary between tool suites (`@game-agent/tool-fs`, `@game-agent/tool-str-replace-editor`), policies (`@game-agent/fs-observation-policy`), and backends (`@game-agent/fs-local`, `@game-agent/fs-sandbox`). Profiles mount a concrete backend rather than this abstract base class.

### Minimal configuration

`@game-agent/fs` exports an abstract `Service` subclass (`super(ctx, 'fs')`) with no plugin `Config`. Concrete providers extend `FileSystem` and implement its abstract methods:

```ts
import type { Context } from '@game-agent/kernel'
import FileSystem, { FsTargetKey, type FsTarget } from '@game-agent/fs'

export class CustomFileSystem extends FileSystem {
  constructor(ctx: Context) {
    super(ctx)
  }

  async resolve(path: string): Promise<FsTarget> {
    return { targetKey: FsTargetKey(path), displayPath: path }
  }
}
```

See [`src/index.ts`](src/index.ts), [`src/types.ts`](src/types.ts), and [`src/errno.ts`](src/errno.ts) for all 16 `FS_ERROR_CODES`, outcome contracts, and `fsErrorFromErrno()`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Opaque identity and freshness**: `FsTargetKey` and `FsVersion` are branded opaque strings so consumers never parse backend keys or invent versions; `resolve()` maps aliases to one `targetKey`, while `lstat()` probes symlink entries without following the final component.
- **Single-slot intent waterfalls**: `Context` augments `'fs/write-intent'`, `'fs/edit-intent'`, and `'fs/delete-intent'` as waterfall events where the first listener returning an intent/version owns the guard, while `'fs/observed'` emits synchronous presence or absence records.
- **Bounded diff basis and split move outcomes**: `FsWriteOutcome`, `FsDeleteOutcome`, and `FsMoveOutcome` carry bounded LF-normalized `before`/`after` strings (or `null` when unavailable) and report `sourceDeleted: false` with `sourceFailure` if a move publishes its destination before source removal fails.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `FileSystem` abstract service, `Context.fs` augmentation, and `fs/*` event declarations |
| [`src/types.ts`](src/types.ts) | `FsTarget`, `FsInfo`, `FsPathInfo`, `FsWriteIntent`, outcomes, `FS_ERROR_CODES`, and `FsError` |
| [`src/errno.ts`](src/errno.ts) | `fsErrorFromErrno()` mapping Node/POSIX `errno` values into `FsError` codes |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Filesystem Group Overview](../README.md) — compares all packages in the `fs/` group.
- [`@game-agent/fs-local`](../fs-local/README.md) — local host-filesystem implementation of `FileSystem`.
- [`@game-agent/fs-sandbox`](../fs-sandbox/README.md) — write-fencing wrapper around `LocalFileSystem`.
- [`@game-agent/fs-observation-policy`](../fs-observation-policy/README.md) — `fs/*` event listener enforcing read-before-edit guards.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-fs`, `@game-agent/tool-str-replace-editor`, and `@game-agent/fs-observation-policy`: this package defines `FsError` codes, `displayPath` shapes, and mutation outcome contracts surfaced to model tools without registering tools or prompt sections directly.

#### KV Cache effect

None directly; `@game-agent/fs` registers no system prompts or tool schemas of its own.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/types.ts`](src/types.ts):

- Provides only the abstract `FileSystem` service class; a concrete provider such as `@game-agent/fs-local` or `@game-agent/fs-sandbox` must be mounted for `ctx.fs` to exist at runtime.
- Default `watch()` rejects with `FS_IO_ERROR` and default `processPathFromHostPath()` returns `undefined` unless overridden by a concrete provider.
- `sandboxMode` defaults to `undefined`, so confinement and `FS_SANDBOX_DENIED` enforcement require a sandboxing provider such as `@game-agent/fs-sandbox`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
