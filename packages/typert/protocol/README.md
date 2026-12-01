---
description: "Compiler-independent Remote method decorators, error/JSON carriers, and Typert protocol types shared by hosts and clients."
kind: "package-library"
---

# @game-agent/typert-protocol

English | [中文](README.zh.md)

## Summary

`@game-agent/typert-protocol` defines the compiler-independent RPC decorators, service bindings, error carriers, JSON validation helpers, and TypeScript protocol contracts shared across **game-agent** hosts, clients, and generated `./remote` artifacts. Service authors use `@Remote`, `@RemoteScope`, `TypertRemoteService`, `RemoteError`, and `principalOf` without pulling in `typescript` or `zod` at runtime, while client assemblies consume `createTypertRemoteInfo`, `RemoteResult`, and `RemoteStreamHandle`. It performs no AST analysis and never validates strict wire schemas on its own.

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

Import `@game-agent/typert-protocol` when marking kernel services for Remote export, throwing typed `RemoteError` failures, reading `ctx.invocation`, or assembling generated `./remote` definitions.

### When to choose it

Business packages, controllers (`@game-agent/api-*`), and gateways (`@game-agent/api-remote-gateway`) depend on `@game-agent/typert-protocol` (plus its `./types` and `./remote-info` subpaths) instead of `@game-agent/typert-generator` so runtime bundles stay free of TypeScript compiler dependencies.

### Entry point

Decorate methods on a `TypertRemoteService` subclass and read call provenance or prototype markers as exported in [`src/index.ts`](src/index.ts):

```ts
import type { Context } from '@game-agent/kernel'
import { Remote, TypertRemoteService, principalOf } from '@game-agent/typert-protocol'

export class ExampleService extends TypertRemoteService {
  constructor(ctx: Context) {
    super(ctx, 'example')
  }

  @Remote
  async ping(): Promise<string> {
    const caller = principalOf(this.ctx.invocation)
    return caller === undefined ? 'owner' : caller.kind
  }
}
```

Prototype markers are validated at decoration time (rejecting private/static members, non-segment names, or empty `resources`), while `isRemoteJsonValue` and `remoteErrorOf` return booleans or `undefined` across module realms. Exact interface contracts live in [`src/types.ts`](src/types.ts).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how prototype descriptors, invocation bindings, and cross-realm markers work without compiler support; public decorators and types are covered in [Use this package](#use-this-package).

### Design concept

`@Remote` and `@RemoteScope` are standard stage-3 ECMAScript method decorators that attach a frozen version-1 descriptor (`@game-agent/typert-protocol/remote-methods`) on the service class prototype via `addInitializer`; `remoteMethods(service)` reads back shallow copies in declaration order. `bindTypertRemote` and `TypertRemoteService` install a root `Context` accessor for `invocation` defaulting to `undefined` outside gateway-derived call contexts. `RemoteError` extends `GameAgentError` with `isDSHRemoteError: true` so `remoteErrorOf` recognizes errors across bundle or realm boundaries by marker and `code` instead of `instanceof`. `isRemoteJsonValue` walks plain objects and dense arrays while rejecting `NaN`, infinities, `-0`, cycles, symbol keys, and non-plain prototypes (`isRemoteUplinkItem` also admits top-level `undefined`). `createTypertRemoteInfo(spec, zod)` in `src/remote-info.ts` builds lazy descriptors, `input({ strict })` parsers/JSON Schemas, and direct `invoke` wrappers using the caller's Zod instance.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `@Remote`, `@RemoteScope`, `TypertRemoteService`, `bindTypertRemote`, `remoteMethods`, and segment checks |
| [`src/types.ts`](src/types.ts) | Protocol contracts, `Context` (`typert`, `invocation`), `RemoteResult`, `RemoteStreamHandle`, and registry interfaces (`./types`) |
| [`src/remote-info.ts`](src/remote-info.ts) | Lazy `createTypertRemoteInfo` and `isTypertRemoteMethod` (`./remote-info`) |
| [`src/remote-error.ts`](src/remote-error.ts) | Cross-realm `RemoteError` and `remoteErrorOf` |
| [`src/remote-access.ts`](src/remote-access.ts) | `RemoteAccessResourceKind`, `RemoteAccessResource`, and `RemoteAccessResourceOf` |
| [`src/principal.ts`](src/principal.ts) | `principalOf` helper returning non-owner caller identity |
| [`src/owned-value.ts`](src/owned-value.ts) | `TYPERT_OWNED_VALUE` symbol, `typertOwnedValue`, and `isTypertOwnedValue` |
| [`src/json-value.ts`](src/json-value.ts) | `isRemoteJsonValue` and `isRemoteUplinkItem` lossless JSON guards |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [typert/ package group](../README.md) — overview of the Typert protocol, generator, registry, and loader.
- [@game-agent/typert-registry](../registry/README.md) — concrete `ctx.typert` runtime implementation of `TypertRegistryContract`.
- [@game-agent/typert-generator](../generator/README.md) — build-time compiler producing descriptors consumed by `createTypertRemoteInfo`.
- [@game-agent/error](../../util/error/README.md) — `GameAgentError` base class extended by `RemoteError`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/typert-protocol` defines RPC decorators, wire safety guards, and TypeScript protocol contracts without registering model tools, prompts, or messages.

#### KV Cache effect

This library never constructs or alters model inputs or tool definitions, so it has no effect on KV Cache behavior.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Current implementation limits verified from source and tests:

- `@Remote` and `@RemoteScope` decorators record only prototype-level names, streaming mode, receiver kind, and resource readers; strict parameter codecs and JSON Schema projections require build-time generation by `@game-agent/typert-generator`.
- `remoteErrorOf` identifies `RemoteError` instances structurally via `isDSHRemoteError: true` and string `code` rather than `instanceof`, so arbitrary errors lacking that marker are not recognized as typed remote failures.
- `isRemoteJsonValue` rejects `-0`, non-finite numbers, sparse arrays, symbol keys, and non-plain prototypes; top-level `undefined` is accepted only by `isRemoteUplinkItem`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
