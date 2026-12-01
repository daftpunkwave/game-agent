---
description: "SPA static dist server occupying ctx.webServer fallback to serve index.html and static assets safely."
kind: "package-reference"
---

# @game-agent/host-frontend-static

English | [中文](README.zh.md)

## Summary

`@game-agent/host-frontend-static` serves a compiled single-page web application (`distIndex`) on the `ctx.webServer` fallback seat (`inject = ['webServer', 'connection']`). It resolves asset paths safely under the directory of `distIndex` to block path traversal, injects per-`Peer` boot payloads via `webServer.renderIndex`, and returns clean 404 responses for missing asset requests.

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

### When to choose it

Choose `@game-agent/host-frontend-static` when serving a built static frontend bundle alongside `/api` host controllers on `ctx.webServer`. Do not mount it alongside another fallback handler on the same `WebServer`, as only one fallback seat exists.

### Minimal configuration

`@game-agent/host-frontend-static` requires `distIndex` (the absolute path to `index.html`) in [`src/index.ts`](src/index.ts):

```yaml
- id: frontend-static
  name: '@game-agent/host-frontend-static'
  config:
    distIndex: /path/to/dist/index.html
```

| Field | Default | Purpose |
|---|---|---|
| `distIndex` | (required) | Absolute path to `index.html` inside the built SPA `dist` root |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Calling `apply` computes `distRoot = dirname(config.distIndex)` and claims `ctx.webServer.registerFallback`. Incoming requests decode and normalize URL pathnames against `distRoot`, rejecting traversal attempts outside the root, serving existing static files directly, and falling back to authenticated SPA index rendering (`webServer.renderIndex`) when serving the HTML shell.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin `apply` (`name = 'frontend-static'`), `Config` schema, traversal guards, and fallback asset handler |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`host/`](../README.md) — group overview of host web services.
- [`@game-agent/host-webserver`](../webserver/README.md) — owns `registerFallback` and `renderIndex` index injection hooks.
- [`@game-agent/host-authentication-token`](../authentication-token/README.md) — authenticates browser index requests into `Peer` identities.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/host-frontend-static` serves compiled HTTP/HTML/asset responses without modifying LLM requests or tools.

#### KV Cache effect

This package never touches model prompts or conversation history, leaving KV Cache prefixes unaffected.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Asset serving obeys single-fallback and local-filesystem bounds:

- Occupies the single `webServer.registerFallback` slot and fails if a conflicting fallback plugin mounts on the same `WebServer`.
- Requires a pre-built `distIndex` file reachable on local disk; does not launch or proxy a frontend dev server.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
