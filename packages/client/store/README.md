---
description: "React-free observable snapshot and store contracts with a Zustand vanilla and Immer engine: createSnapshotStore, defineStore, and store handles for client code."
kind: "package-library"
---

# @game-agent/client-store

English | [中文](README.zh.md)

## Summary

`@game-agent/client-store` defines framework-neutral snapshot and store contracts (`ObservableSnapshot`, `StoreSpec`, `StoreHandle`, `StoreInstance`, `PropsStore`) and ships the engine behind them over Zustand vanilla and Immer, without React. `createSnapshotStore` builds a writable store with `update` and `set`; `defineStore` turns an `init`/`persist`/`actions` declaration into a handle whose declared actions form the complete write set components see. Selector hooks for a render framework are typed here but built elsewhere.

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

Use `createSnapshotStore` for a bare observable state container any client code may update, and `defineStore` when every write must go through a declared action set. Import only `ObservableSnapshot` when a source needs nothing beyond `getSnapshot` and `subscribe`, as [`@game-agent/client-config`](../config/README.md) does for synced configuration fields.

### Entry point

Create a store, subscribe to it, and write through an Immer draft; see [`src/index.ts`](src/index.ts) and [`src/contract.ts`](src/contract.ts) for the exact contracts.

```ts
import { createSnapshotStore, defineStore } from '@game-agent/client-store'

const status = createSnapshotStore({ online: true })
const unsubscribe = status.subscribe(() => { render(status.getSnapshot()) })
status.update((draft) => { draft.online = false })
unsubscribe()

const counter = defineStore({
  init: () => ({ count: 0 }),
  actions: { add: (draft, by: number) => { draft.count += by } },
})
counter.create().actions.add(2)
```

With the default `flush: 'sync'`, subscribers run in the same tick as the change; `flush: 'raf'` coalesces one animation frame of changes into one notification and falls back to a microtask where `requestAnimationFrame` is absent. A subscriber that throws is logged and does not stop the others. `persist: { name }` keeps the whole value as JSON in `localStorage`; when storage is missing or fails, the store keeps working without persistence.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

`createSnapshotStore` wraps `createStore` from `zustand/vanilla` with `subscribeWithSelector`. `update` runs Immer `produce` and replaces the state wholesale, so scalar and array roots work; `set` deep-freezes the value outside production because it bypasses Immer. Persistence is hand-written whole-value JSON, because the Zustand persist middleware spreads primitive state into an object. `defineStore` returns an engine handle whose `create(scopeKey)` suffixes the persist key with `.<scopeKey>` and binds each action to `store.update`; `clearPersisted()` removes the stored entry, which scope teardown never does.

| File | Role |
|---|---|
| [`src/contract.ts`](src/contract.ts) | Framework-neutral contracts: `ObservableSnapshot`, selector hook types, `ActionsDecl`, `StoreSpec`, `StoreHandle`, `StoreInstance`, `PropsStore`, `DefineStore` |
| [`src/index.ts`](src/index.ts) | Engine: `createSnapshotStore`, `defineStore`, `SnapshotStore`, `notifySubscribers`, `shallowEqual`, and contract re-exports |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`client/`](../README.md) — group overview of client connections, stores, and uploads.
- [`@game-agent/client-config`](../config/README.md) — synced configuration fields built on `ObservableSnapshot`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/client-store` holds client-side state and never formats model prompts, messages, or tools.

#### KV Cache effect

Client store state never enters model requests, so the package has no KV Cache impact.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- No React or other framework binding ships here: `SnapshotSelectorHook` and `PropsStore` are types only, and the render layer that builds selector hooks is not part of this repository.
- Persistence uses `localStorage` only, and every instance created under the same resolved persist key shares one stored entry; callers keep one live instance per key.
- With `flush: 'raf'`, a component that mounts mid-frame can read newer state than existing subscribers have been notified of until the next flush.

### Dev Note

<a id="dev-note"></a>

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
