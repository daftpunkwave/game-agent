---
description: "The web package group: the ctx.web provider registry, the anonymous HTTP(S) fetch provider, and the model-facing web_search and web_fetch tools under packages/web/."
kind: "package-group"
---

# web/ — Web Search and Fetch

English | [中文](README.zh.md)

## Summary

The `web` package group gives agents web search and page fetching through replaceable providers. `@game-agent/web` registers `ctx.web`, a registry of search and fetch providers with execution-time selection; `@game-agent/web-fetch-http` is an anonymous HTTP(S) fetch provider; `@game-agent/tool-web` exposes `web_search` and `web_fetch` to the model. The repository ships no search provider, so `web_search` fails with `WEB_PROVIDER_UNAVAILABLE` until a deployment registers one.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

The three packages split the provider registry, one fetch provider, and the model-facing tools.

| Package | Service / Plugin | Role |
|---|---|---|
| [`web/`](web/README.md) | `ctx.web` (`WebRuntime`) | Search and fetch provider registry, provider selection, and the `listProviders` Remote method |
| [`web-fetch-http/`](web-fetch-http/README.md) | `web-fetch-http` | Anonymous HTTP(S) fetch provider registered as `http` |
| [`tool-web/`](tool-web/README.md) | `tool-web` | Model-facing `web_search` and `web_fetch` tools with prompt guidance |

<a id="related-documentation"></a>
## Related documentation

- [`@game-agent/tools`](../core/tools/README.md) — tool registry and execution pipeline the web tools run through.
- [`@game-agent/http-proxy`](../util/http-proxy/README.md) — process-wide proxy policy that outbound fetches follow.
- [`@game-agent/tool-call-timeout-policy`](../guard/timeout-policy/README.md) — enforces the per-tool deadlines the web tools declare.

<a id="dev-note"></a>
## Dev Note

None.
