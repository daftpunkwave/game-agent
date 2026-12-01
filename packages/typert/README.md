---
description: "The typert package group: compiler-independent Remote protocol, AST artifact generator, runtime registry, and loader integration."
kind: "package-group"
---

# typert/ — Type Reflection & Remote Protocol

English | [中文](README.zh.md)

## Summary

The `typert/` package group powers build-time TypeScript reflection, Zod schema emission, and `@Remote` RPC metadata across **game-agent**. `@game-agent/typert-protocol` defines decorators and carrier-independent types shared by host services and browser clients, while `@game-agent/typert-generator` analyzes workspace sources during `pnpm build` to emit `./typert` and `./remote` artifacts. At runtime, `@game-agent/typert-registry` hosts the `ctx.typert` store and `@game-agent/typert-loader` automatically registers mounted plugin manifests.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

`packages/typert/` splits build-time analysis from lightweight runtime contracts and kernel registration:

| Package | Kind | Role |
|---|---|---|
| [`protocol/`](protocol/README.md) | `package-library` | `@Remote`/`@RemoteScope` decorators, `TypertRemoteService`, `RemoteError`, JSON checks, and `ctx.typert` / `ctx.invocation` types |
| [`generator/`](generator/README.md) | `package-library` | `WorkspaceAnalyzer`, `TypeGraph` renderer, `FaceModelEmitter`, `projectToolSchema`, and `WorkspaceTypertGenerator` |
| [`registry/`](registry/README.md) | `package-reference` | Kernel `Service` (`ctx.typert`, `TypertRegistry`) storing schemas, reflection models, invocations, lookups, contexts, and resources |
| [`loader/`](loader/README.md) | `package-reference` | Kernel plugin (`typert-loader`) tracking `ctx.loader` entries and explicit `packages` to mount host `./typert` manifests |

<a id="related-documentation"></a>
## Related documentation

- [API, SDK, Host, Boot, and Bundles](../../docs/subsystems/api-and-sdk.md) — how Typert underpins remote gateways, BFF controllers, and client bindings.
- [Development guide](../../docs/development.md) — build order running `pnpm generate:typert` before composite `tsc -b`.
- [@game-agent/api-remote-gateway](../api/remote-gateway/README.md) — host RPC gateway consuming `ctx.typert` descriptors and resources.

<a id="dev-note"></a>
## Dev Note

None.
