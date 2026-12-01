---
description: "Scoped-context registration and event-routing library (@game-agent/scope): mints isolated Kernel scopes, layers per-scope registries, and routes scoped events."
kind: "package-library"
---

# @game-agent/scope

English | [中文](README.zh.md)

## Summary

`@game-agent/scope` provides scope identity tagging (`createScope`, `scopeOf`), parent-child scope chaining (`bindScopeParent`), routing-only event carriers (`scopeTarget`, `carrierKeyOf`), and insertion-ordered registry storage (`ScopedLayers`, `NamedEntries`, `AnonymousEntries`) on top of `@game-agent/kernel`. Registries such as `@game-agent/agent`, `@game-agent/session`, `@game-agent/system-prompt`, and `@game-agent/tools` use it so registrations inherit down scope chains while events route up to ancestor listeners. Use this library when building scope-aware registries or agents; it exports pure functions and classes with no plugin entry.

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

### When to use it

Use `@game-agent/scope` when minting per-agent or per-preset child `Context` scopes (`createScope`), building scope-layered registries (`ScopedLayers`), or routing `ctx.events` selectively via `scopeTarget` and `Scoped<T>`.

### Entry point

Mint a `Scope`, inspect its key with `scopeOf(ctx)`, and attach a `Context.filter` listener or `ScopedLayers` store. See [`src/index.ts`](src/index.ts) and [`src/store.ts`](src/store.ts) for complete contracts.

```ts
import { createScope, scopeOf, scopeTarget } from '@game-agent/scope'

const scope = createScope(rootCtx, { key: {}, name: 'agent:a1' })
const key = scopeOf(scope.ctx)
const target = scopeTarget(agent)
await scope.dispose()
```

`createScope()` returns `{ ctx, rawDispose, dispose }`, where `dispose()` awaits full fiber quiescence (including `fiber.inertia`) across concurrent callers and throws if `key` is already bound or invalid.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how scope ancestry, event carriers, and layered stores interact; usage is covered in [Use this package](#use-this-package).

### Design concept

`createScope` mounts a shared no-op backing plugin fiber in a child context carrying `kScope` (`scopeOf(ctx)`) and a `Context.filter` hook that matches listeners against `scopeChainOf(carrierKeyOf(thisArg))`. This creates two complementary directions over the same `scopeParents` `WeakMap`: `ScopedLayers` walks down from root to leaf so child scopes inherit ancestor registrations while shadowing or removing cleanly via `ctx.effect()`, whereas event dispatch walks up so listeners registered on an ancestor or root scope still receive events dispatched to a descendant carrier. `bindScopeParent()` prevents cycles and returns a privileged `ScopeParentBinding.rebind()` handle so only the original binder can re-link a key.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `createScope()`, `scopeOf()`, `bindScopeParent()`, `scopeChainOf()`, and `scopeTarget()` |
| [`src/store.ts`](src/store.ts) | `ScopedLayers`, `NamedEntries`, `AnonymousEntries`, and `ScopeLayer` storage primitives |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/core/`](../README.md) — group overview of runtime and loop packages.
- [`@game-agent/kernel`](../../kernel/kernel/README.md) — `Context`, `Context.filter`, and `Fiber` lifecycle primitives extended by `scope`.
- [`@game-agent/agent`](../agent/README.md) — builds `agentCarrier` and `agentEvents` on top of `scopeTarget` and `createScope`.
- [`@game-agent/tools`](../tools/README.md) — layers global and per-agent tools, restrictions, and guards via `ScopedLayers`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tools` and `@game-agent/system-prompt`: `@game-agent/scope` produces no model messages or prompts itself, but determines which scoped prompt sections, variables, and tool definitions are visible to each agent's assembly.

#### KV Cache effect

None directly; scope isolation lets per-agent presets override tools or persona sections cleanly without mutating global registries shared by other concurrent agents.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the strict scope-binding and carrier invariants:

- **Single-binder parent link**: `bindScopeParent(key, parent)` throws if `key` already has a parent; only the holder of the returned `ScopeParentBinding` can call `rebind()`.
- **Cycle rejection**: `bindScopeParent` and `rebind` reject any parent link that forms a cycle in `scopeParents`.
- **Carriers expose no subject properties**: `scopeTarget()` returns an opaque `Scoped<T>` carrier holding only the `ScopeKey` in a `WeakMap`; listeners must read the subject from the event payload.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
