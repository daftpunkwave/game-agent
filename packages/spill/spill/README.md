---
description: "Abstract ctx.spillStore Service Definition defining saveText persistence and SpillRef locators for oversized tool and session outputs."
kind: "package-reference"
---

# @game-agent/spill

English | [中文](README.zh.md)

## Summary

`@game-agent/spill` defines the abstract `SpillStore` service (`ctx.spillStore`) and wire-safe vocabulary (`SaveTextSpill`, `SpillRef`, `SpillLocator`) for persisting oversized text outside the prompt window. Consumers call `ctx.spillStore.saveText()` with a session owner, source descriptor, suggested filename, and full UTF-8 content, receiving an opaque locator, exact byte count, and retrieval guidance. This package owns only the seam contract; `@game-agent/spill-local` supplies local filesystem persistence, and `@game-agent/spill-policy` owns tool-output bounding. Loading two `SpillStore` providers on one `Context` fails per kernel duplicate-service rules.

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

Subclass `SpillStore` to build a custom storage backend, or read `ctx.get('spillStore')` in plugins that persist oversized text optionally.

### When to choose it

Depend on `@game-agent/spill` when writing a new storage backend (such as remote or database spill storage) or when consuming `ctx.spillStore` without coupling to `@game-agent/spill-local`. Profile deployments should mount a concrete provider such as `@game-agent/spill-local` instead of mounting this abstract base directly.

### Minimal configuration

`@game-agent/spill` is an abstract `Service` subclass (`super(ctx, 'spillStore')`) with no runtime `Config`. Concrete providers subclass and mount via `ctx.plugin(...)`:

```ts
import type { Context } from '@game-agent/kernel'
import SpillStore, { type SaveTextSpill, type SpillRef, SpillLocator } from '@game-agent/spill'

export class CustomSpillStore extends SpillStore {
  constructor(ctx: Context) {
    super(ctx)
  }

  async saveText(input: SaveTextSpill): Promise<SpillRef> {
    return { locator: SpillLocator(`memory://${input.owner.sessionId}/${input.suggestedName}`), bytes: Buffer.byteLength(input.content, 'utf8'), retrievalHint: 'Fetch by locator.' }
  }
}
```

See [`src/index.ts`](src/index.ts) and [`src/types.ts`](src/types.ts) for the full `SpillStore` contract, `SpillSource`, and `SpillOwner` rules.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

`SpillStore` isolates storage mechanics from retention and retrieval policies by exposing a single asynchronous `saveText(input)` method.

### Design concept

- **Single-method seam**: `SpillStore` intentionally exposes only `saveText`; token-budget retention belongs to `@game-agent/spill-policy`, omission formatting belongs to `@game-agent/output-retention`, and file reading/grepping belongs to tool packages.
- **Session-scoped ownership**: `SaveTextSpill.owner.sessionId` lets backends isolate artifacts per producing session; forked sessions inherit existing locators in their seeded log without copying prior artifacts, and write new spills under the child session ID.
- **Fail-loud rejection**: Backends must reject `saveText` on storage failures (permissions, `ENOSPC`, backend unavailability) so callers decide whether to degrade to inline retention.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SpillStore` abstract `Service` class and `Context['spillStore']` augmentation |
| [`src/types.ts`](src/types.ts) | `SpillLocator`, `SpillOwner`, `SpillSource`, `SaveTextSpill`, and `SpillRef` contracts |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Spill Group Overview](../README.md) — overview of the seam, local backend, and retention policy.
- [`@game-agent/spill-local`](../spill-local/README.md) — local-filesystem `SpillStore` implementation with `0700`/`0600` permissions and startup sweeps.
- [`@game-agent/spill-policy`](../spill-policy/README.md) — consumes `ctx.spillStore` to bound oversized tool results.
- [`@game-agent/session-reference`](../../context/session-reference/README.md) — consumes `ctx.spillStore` for full referenced session snapshots.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/spill-policy` and `@game-agent/session-reference`: `ctx.spillStore.saveText()` returns a `SpillRef` (`locator`, `bytes`, `retrievalHint`) that callers embed into model-facing truncation notices so the model can retrieve full content on demand.

#### KV Cache effect

None directly; the service itself appends no messages or tool declarations to model requests.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/types.ts`](src/types.ts):

- Provides only an abstract `Service` definition (`saveText`); mounting `@game-agent/spill` directly without a concrete subclass throws `TypeError` or fails abstract fulfillment unless a provider like `@game-agent/spill-local` is loaded.
- Exposes no read, search, listing, or expiration API on `SpillStore`; retrieval relies on external tools matching each backend's `retrievalHint`.
- `SpillSource` (`tool` or `session-reference`) is descriptive metadata only and provides no access-control enforcement.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
