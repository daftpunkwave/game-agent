---
description: "Kernel ctx.typert service storing generated schemas, reflection metadata, invocations, lookups, contexts, and resources."
kind: "package-reference"
---

# @game-agent/typert-registry

English | [中文](README.zh.md)

## Summary

`@game-agent/typert-registry` provides the `ctx.typert` (`TypertRegistry`) kernel service that stores generated schemas, package reflection metadata, invocation descriptors, lookup/context resolvers, and resource declarations on both host and browser client contexts. Contributions register atomically via `ctx.effect` and return awaitable `TypertDisposer` functions that withdraw every schema, descriptor, and provider when their owning fiber unloads. Duplicate keys or malformed endpoints fail immediately, while Zod schemas materialize lazily on first lookup.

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

Mount `@game-agent/typert-registry` once at the kernel root so `@game-agent/typert-loader`, gateways, and domain plugins can register and query runtime schemas and descriptors on `ctx.typert`.

### When to choose it

Choose `@game-agent/typert-registry` as the single `ctx.typert` provider on both Node.js hosts (default entry) and browser client roots (`@game-agent/typert-registry/client`). Pair it with `@game-agent/typert-loader` to auto-mount `./typert` artifacts, or call `ctx.typert.register()` manually in standalone compositions and tests.

### Minimal configuration

Mount the host plugin in `game-agent.patch.yml` (no `Config` fields) or install the client entry (`./client`) in browser roots:

```yaml
- id: typert
  name: '@game-agent/typert-registry'
```

Helper functions (`typertKey`, `typertPackageKey`, `typertEndpoint`) and service methods (`register`, `get`, `resolve`, `list`, `getPackage`, `listPackages`, `toJSONSchema`, plus `local`, `remotes`, `lookups`, `contexts`, `resources`) are declared in [`src/index.ts`](src/index.ts) and [`src/service.ts`](src/service.ts).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how `TypertRegistry` isolates host/client stores, validates atomic contributions, and manages fiber-scoped disposal; mount instructions are in [Use this package](#use-this-package).

### Design concept

`TypertRegistry` (`super(ctx, 'typert')`) delegates storage to five scoped stores: `localStore` (current-environment `InvocationDescriptor` entries with `hasSeen` lifetime tracking), `remoteStore` (consumer-mounted `TypertRemoteContribution` packages), `lookupStore` (host object lookup providers and composition-overridable `configure` resolvers), `contextStore` (`registerHost`/`configureHost`/`registerClient` context adapters), and `resourceStore` (`field` or `resolve` declarations for non-`global` resource kinds). Calling `ctx.typert.register(contribution)` validates the `<package>#<face>` package identity, schema keys (`<package>#<name>`), and invocation descriptors up front before binding registration and cleanup to `this.ctx.effect(...)`. Registered `ZodType` factories stay unevaluated until `get`, `resolve`, or `list` caches them; `toJSONSchema` builds a fresh JSON Schema on demand. Change subscribers run inside contained try/catch blocks, logging failures via `ctx.logger.warn` without disrupting other observers.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Host entry re-exporting `TypertRegistry`, helpers, types, and `TypertRegistryContract` augmentation |
| [`src/client/index.ts`](src/client/index.ts) | Browser client plugin entry (`inject = []`, `apply`) mounting `TypertRegistry` (`./client`) |
| [`src/service.ts`](src/service.ts) | `TypertRegistry` service, validation rules, and scoped `local`/`remotes`/`lookups`/`contexts`/`resources` stores |
| [`src/types.ts`](src/types.ts) | Pure generated reflection, schema factory, and filter interfaces (`./types`) |
| [`locale/en.json`](locale/en.json) | English plugin metadata title (`typert-registry`) |
| [`locale/zh.json`](locale/zh.json) | Chinese plugin metadata title |
| [`tests/typert.spec.ts`](tests/typert.spec.ts) | Unit suite covering atomic registration, lazy schemas, lookup/context overrides, and disposal |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [typert/ package group](../README.md) — overview of the Typert protocol, generator, registry, and loader.
- [@game-agent/typert-protocol](../protocol/README.md) — `TypertRegistryContract` and invocation/resource types implemented here.
- [@game-agent/typert-loader](../loader/README.md) — automatic loader integration feeding host `./typert` manifests into `ctx.typert`.
- [@game-agent/api-remote-gateway](../../api/remote-gateway/README.md) — consumer dispatching Remote methods using `ctx.typert`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/typert-registry` acts purely as an in-process runtime store for generated schemas and reflection descriptors without exposing model tools, prompts, or messages.

#### KV Cache effect

This package never touches model requests, tool definitions, or conversation history, so it has no effect on KV Cache behavior.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Current implementation limits verified from source and tests:

- Rejects duplicate registrations across `<package>#<face>`, schema keys (`<package>#<name>`), endpoints (`<namespace>/<method>`), lookup keys, context keys, and resource kinds; updating an entry requires disposing its previous registration first.
- `toJSONSchema` runs `z.toJSONSchema` on every invocation without caching the JSON Schema object, whereas `get` and `resolve` cache materialized `ZodType` instances.
- Performs no TypeScript reflection or schema synthesis at runtime; contributions lacking `./typert` build artifacts must be assembled manually for `ctx.typert.register()`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
