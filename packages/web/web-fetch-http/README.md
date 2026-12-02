---
description: "Anonymous HTTP(S) fetch provider for ctx.web that retrieves one page with byte, character, redirect, and time limits and decodes HTML or text bodies."
kind: "package-reference"
---

# @game-agent/web-fetch-http

English | [中文](README.zh.md)

## Summary

`@game-agent/web-fetch-http` registers an anonymous HTTP(S) fetch provider with `ctx.web` under the id `http`. It sends one GET through the process-wide HTTP dispatcher, so the installed proxy policy applies, follows only same-origin redirects, and returns decoded HTML or text within byte, character, and time limits. URLs with other schemes or embedded credentials are rejected before any request. Choose it as the default `web_fetch` backend; it sends no cookies or credentials, runs no JavaScript, and does not restrict destinations by address.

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

Mount the provider after `@game-agent/web` and select it with `fetchProvider: http` on the `web` row.

### When to choose it

Choose `@game-agent/web-fetch-http` when public or intranet pages can be fetched without signing in. Because it reaches private, loopback, and link-local addresses like public ones, a deployment that must keep agents off internal hosts disables `web_fetch` or routes traffic through a filtering proxy.

### Minimal configuration

```yaml
- id: web-fetch-http
  name: '@game-agent/web-fetch-http'
```

| Field | Type | Default | Description |
|---|---|---|---|
| `maxResponseBytes` | `number` | `5000000` | Response body bytes read; a larger declared `Content-Length` fails, a longer stream is cut off |
| `maxBodyChars` | `number` | `100000` | Decoded body characters kept |
| `timeoutMs` | `number` | `30000` | Default fetch timeout, at most the Node.js timer maximum |
| `maxRedirects` | `number` | `5` | Same-origin redirect hops followed; `0` follows none |
| `userAgent` | `string` | `game-agent/0.0.1 (+https://github.com/daftpunkwave/game-agent)` | `User-Agent` header of every request |

[`src/index.ts`](src/index.ts) defines `Config` and validates every limit at load.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains one fetch; configuration is covered in [Use this package](#use-this-package).

### Design concept

`apply()` validates the limits and registers an `HttpFetchProvider`. A fetch first checks the URL with `validateFetchUrl()`: length, `http:` or `https:` only, and no user name or password. It then requests the page with `undici` and `redirect: 'manual'`, follows a redirect only when scheme, host, and port stay the same, and fails a cross-origin redirect with `WEB_REDIRECT_BLOCKED`. A declared `Content-Length` above `maxResponseBytes` fails with `WEB_FETCH_TOO_LARGE`; otherwise the body is read up to that many bytes, classified by `Content-Type` as HTML or text, decoded with the declared charset, and cut to `maxBodyChars`; other content types fail with `WEB_UNSUPPORTED_CONTENT_TYPE`. Network failures map to `WEB_FETCH_*` codes.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, `Config`, limit validation, and registration |
| [`src/provider.ts`](src/provider.ts) | `HttpFetchProvider`: request, redirects, body reading, and decoding |
| [`src/policy.ts`](src/policy.ts) | URL validation, same-origin check, content-type classification, and charset resolution |
| [`src/transport-failure.ts`](src/transport-failure.ts) | Mapping of network and abort errors to `WebError` codes |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/web/`](../README.md) — group overview of the web registry, fetch provider, and tools.
- [`@game-agent/web`](../web/README.md) — the registry that selects this provider.
- [`@game-agent/tool-web`](../tool-web/README.md) — the `web_fetch` tool that renders the fetched body for the model.
- [`@game-agent/http-proxy`](../../util/http-proxy/README.md) — proxy policy applied by the process-wide dispatcher.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through [`@game-agent/tool-web`](../tool-web/README.md), which renders this provider's result as the `web_fetch` tool output.

#### KV Cache effect

The provider adds no prompt text or tools; only `web_fetch` results it produces enter the conversation.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current behavior verified in [`src/policy.ts`](src/policy.ts) and [`src/provider.ts`](src/provider.ts):

- Destinations are not restricted by address; private, loopback, and link-local hosts are fetched like public ones.
- Pages that need JavaScript or sign-in come back as their unrendered HTML, and PDFs and other binary types are rejected.
- Cross-origin redirects are refused rather than followed, so the model must fetch the new origin in a separate call.
- A response that declares a `Content-Length` above `maxResponseBytes` fails instead of returning a partial body; undeclared longer bodies and text beyond `maxBodyChars` are truncated.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
