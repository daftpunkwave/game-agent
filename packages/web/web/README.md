---
description: "Web access registry (ctx.web) for search and fetch providers with registration-order-independent selection, the WebError taxonomy, and a listProviders Remote method for provider pickers."
kind: "package-reference"
---

# @game-agent/web

English | [中文](README.zh.md)

## Summary

`@game-agent/web` registers `ctx.web` (`WebRuntime`), a registry of search and fetch providers that the web tools call. Each search or fetch selects its provider when it runs: the configured id, otherwise a route-preferred search provider, otherwise the single usable provider; selection never depends on registration order. Failures are `WebError`s with stable codes, and `listProviders` lets clients build provider pickers. Choose it as the base of any web capability; it performs no network access itself.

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

Mount `web` before any provider and before [`@game-agent/tool-web`](../tool-web/README.md); providers call `registerSearchProvider()` or `registerFetchProvider()`.

### When to choose it

Choose `@game-agent/web` whenever an agent should search or fetch web content, and to plug a new search or fetch backend in without changing the tools. A provider implements `WebSearchProvider` or `WebFetchProvider` (`id`, `available()`, optional `ready()`, and `search()` or `fetch()`) from [`src/types.ts`](src/types.ts).

### Minimal configuration

```yaml
- id: web
  name: '@game-agent/web'
  config:
    fetchProvider: http
```

| Field | Type | Default | Description |
|---|---|---|---|
| `searchProvider` | `string` | none | Search provider id; when unset, `GAME_AGENT_WEB_SEARCH_PROVIDER` applies |
| `fetchProvider` | `string` | none | Fetch provider id; when unset, `GAME_AGENT_WEB_FETCH_PROVIDER` applies |

Both fields are read on every call, so a settings change applies to the next search or fetch. [`src/index.ts`](src/index.ts) defines `WebRuntime` and its `Config`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains provider selection; configuration is covered in [Use this package](#use-this-package).

### Design concept

A configured id must name a registered, available provider (`WEB_PROVIDER_CONFIGURED_MISSING`, `WEB_PROVIDER_CONFIGURED_UNAVAILABLE`). Without one, a search first prefers a provider by the model route of the request it serves: `messages` on the `messages` and `messages-account` routes, `search-api` on other routes and outside a model request. Otherwise the single usable provider wins, several usable ones fail with `WEB_PROVIDER_AMBIGUOUS`, and none fails with `WEB_PROVIDER_UNAVAILABLE`. `searchReady()` and `fetchReady()` ask only the provider that would be selected, and answer true when selection itself fails so the call reports the error. Registration emits `web/providers-changed`; search results are cut to `maxResults`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `WebRuntime`: registries, selection, readiness, `listProviders`, and `web/providers-changed` |
| [`src/types.ts`](src/types.ts) | Provider interfaces, request and result types, `WebError`, and the event declaration |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/web/`](../README.md) — group overview of the web registry, fetch provider, and tools.
- [`@game-agent/web-fetch-http`](../web-fetch-http/README.md) — the fetch provider shipped in this repository.
- [`@game-agent/tool-web`](../tool-web/README.md) — model-facing tools that call `ctx.web`.
- [`@game-agent/api-remotes`](../../api/remotes/README.md) — forwards `web/providers-changed` to Remote clients.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through [`@game-agent/tool-web`](../tool-web/README.md), whose tools are admitted for a model step only while `searchReady()` or `fetchReady()` answers true for that step's route.

#### KV Cache effect

The registry adds no prompt text; registering or removing a provider can change which web tools a step admits, and so the tool list in the request prefix.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current behavior verified in [`src/index.ts`](src/index.ts):

- No search provider ships in this repository; the route preferences name ids (`messages`, `search-api`) that only an added provider can supply.
- With two or more usable providers and none configured, every call fails with `WEB_PROVIDER_AMBIGUOUS`.
- Provider ids are registry keys; registering a second provider with the same id fails with `WEB_DUPLICATE_PROVIDER`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
