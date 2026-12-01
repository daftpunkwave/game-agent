---
description: "Process-wide outbound HTTP proxy policy resolution from launch environments and global undici dispatcher installation."
kind: "package-library"
---

# @game-agent/http-proxy

English | [中文](README.zh.md)

## Summary

`@game-agent/http-proxy` resolves outbound HTTP/HTTPS proxy rules from a launch environment (`http_proxy`/`HTTP_PROXY`, `https_proxy`/`HTTPS_PROXY`, `all_proxy`/`ALL_PROXY`, `no_proxy`/`NO_PROXY`) and installs them as `undici`'s global dispatcher so Node's built-in `fetch()` honors user proxy settings. It automatically merges loopback bypasses (`localhost`, `127.0.0.1`, `::1`, `[::1]`) and treats `127.0.0.0/8`, `::`, `0.0.0.0`, and IPv4-mapped loopback hosts as direct. It also builds per-call dispatchers (`createRouteDispatcher`), queries active routes (`proxyRouteFor`), and computes child or cleared proxy environments (`proxyEnvironmentForChild`, `clearedProxyEnv`).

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

Use `@game-agent/http-proxy` at process startup (`@game-agent/cli`), in subprocess launchers (`@game-agent/subprocess`) forwarding or stripping proxy variables, or in test harnesses isolating replay traffic. Because outbound transport policy is process-wide, it is a plain library with no kernel plugin interface.

### Entry point

Call `installProxyFromEnvironment(env, report, options?)` once before issuing requests, and invoke the returned disposer during teardown. See [`src/index.ts`](src/index.ts) for all five public helpers.

```ts
import { installProxyFromEnvironment, proxyRouteFor } from '@game-agent/http-proxy'

const uninstall = await installProxyFromEnvironment(launchEnv, (msg) => console.warn(msg))
const route = proxyRouteFor(new URL('https://api.example.com'))
// route.proxied ? { proxied: true, proxy, dispatcher } : { proxied: false }
await uninstall()
```

Unsupported schemes (such as `socks5://`) or invalid URLs are skipped with a diagnostic passed to `report` without throwing, leaving that scheme direct; calling `uninstall()` restores the prior global dispatcher, policy, and environment variables, then closes the created `Agent`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains policy resolution, `undici` dispatcher wiring, and child-environment overlays; public contracts are covered in [Use this package](#use-this-package).

### Design concept

The package separates pure policy evaluation ([`src/policy.ts`](src/policy.ts), which never imports `undici`) from process-wide installation ([`src/install.ts`](src/install.ts), which dynamically imports `undici`). Lowercase variables take precedence over uppercase ones while blank values are ignored. `resolveProxyPolicy` resolves each scheme from its own variable, then `ALL_PROXY`, and for HTTPS falls back to `httpProxy` unless the user explicitly set a rejected HTTPS value. `installProxyFromEnvironment` installs a custom `Agent` whose `factory` routes each origin through `proxyForUrl`, ensuring loopback addresses and `noProxy` host/port suffixes stay direct, and publishes normalized values into `process.env` while preserving the outermost user-supplied values for `proxyEnvironmentForChild()`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel exporting installation, route query, and child-env helpers |
| [`src/install.ts`](src/install.ts) | Global `undici` dispatcher lifecycle, `createRouteDispatcher`, `proxyRouteFor`, `proxyEnvironmentForChild`, and `clearedProxyEnv` |
| [`src/policy.ts`](src/policy.ts) | Pure `resolveProxyPolicy`, `proxyForUrl`, `isLoopbackHost`, `bypassesProxy`, and `LOOPBACK_NO_PROXY` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/launch-environment`](../launch-environment/README.md) — layered environment snapshot satisfying `EnvLookup`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/http-proxy` manages outbound HTTP transport routing with no model-facing prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/http-proxy` emits no prompt content or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect `undici` dispatcher semantics and intentional isolation boundaries:

- **HTTP and HTTPS proxy URLs only**: `resolveProxyPolicy` accepts only `http:` and `https:` proxy URLs; SOCKS (`socks:`, `socks4:`, `socks5:`, `socks5h:`) and PAC URLs emit diagnostics and stay direct for Node `fetch()`, though `proxyEnvironmentForChild()` preserves user-supplied SOCKS values for non-Node children such as `curl`.
- **No CIDR matching in `no_proxy`**: `bypassesProxy` matches `*`, host/subdomain suffixes, and optional `:port` entries; CIDR blocks such as `10.0.0.0/8` are not matched.
- **Does not cross worker threads automatically**: `installProxyFromEnvironment` updates the current thread's `undici` global dispatcher only; worker threads evaluating untrusted scripts do not inherit the global dispatcher or proxy credentials automatically.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
