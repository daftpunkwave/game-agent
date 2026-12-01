---
description: "Dependency-free GameAgentError base class carrying a stable machine-routable code, constructor-derived name, and standard ErrorOptions cause chaining."
kind: "package-library"
---

# @game-agent/error

English | [中文](README.zh.md)

## Summary

`@game-agent/error` defines `GameAgentError`, the dependency-free base class for runtime errors across **game-agent**. Every instance carries a stable machine-routable `code` (distinct from the human-readable `message`), sets `name` to `new.target.name`, and preserves `ErrorOptions` (`cause` chaining). Subclassing `GameAgentError` lets gateways, tool executors, subprocess runners, and replay classify failures without parsing error message strings.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

### When to use it

Extend `GameAgentError` whenever defining domain or transport errors (consumed across `@game-agent/atomic-write`, `@game-agent/behavior-tree`, `@game-agent/fleet`, `@game-agent/intent-ledger`, `@game-agent/llm`, `@game-agent/subprocess`, `@game-agent/transport-mcp`, and CLI) so callers route on `error.code` instead of message text. It is a pure error base class with no kernel plugin interface.

### Entry point

Subclass `GameAgentError` or instantiate it directly with `(message, code, options?)`. See [`src/index.ts`](src/index.ts) for exact signatures.

```ts
import { GameAgentError } from '@game-agent/error'

export class AdapterMissingError extends GameAgentError {
  constructor(adapterName: string, cause?: unknown) {
    super(`Missing adapter: ${adapterName}`, 'NO_ADAPTER', { cause })
  }
}
```

`new AdapterMissingError('mcp')` sets `error.name === 'AdapterMissingError'`, `error.code === 'NO_ADAPTER'`, and optional `error.cause` through standard `Error` chaining.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains `GameAgentError` field initialization; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`GameAgentError` extends built-in `Error`, passes `message` and optional `ErrorOptions` to `super(message, options)`, assigns `readonly code: string`, and sets `this.name = new.target.name` so subclasses automatically receive their own constructor name without boilerplate `this.name = ...` assignments.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `GameAgentError` base class |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/atomic-write`](../atomic-write/README.md) — example consumer subclassing `GameAgentError` (`FileLockError`).

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/error` provides a dependency-free `Error` base class with no model-facing prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/error` emits no prompt content or tool schemas.

<a id="dev-note"></a>
## Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
