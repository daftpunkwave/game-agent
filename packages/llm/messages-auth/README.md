---
description: "Model provider request authentication service (ctx.messagesAuth) binding API credentials and billing headers per route."
kind: "package-reference"
---

# @game-agent/messages-auth

English | [中文](README.zh.md)

## Summary

`@game-agent/messages-auth` provides `MessagesAuth` (`ctx.messagesAuth`), binding provider API keys and billing credentials to deployed model route endpoints without leaking secrets into logs or Remote boundaries. Provider route plugins declare accepted credential kinds (`routeKind`), query candidate credentials (`candidates`), and obtain authorized HTTP headers (`authorize`) bound to destination endpoints cleanly.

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

Mount `@game-agent/messages-auth` when running configurable or API-key authenticated Messages routes (`@game-agent/llm-messages-api-key`) that resolve credentials through `@game-agent/credentials` and `@game-agent/launch-environment`.

### Minimal configuration

`@game-agent/messages-auth` exports `MessagesAuth` as default (`ctx.messagesAuth`) and requires no `Config` fields (`config: {}`):

```ts
import MessagesAuth from '@game-agent/messages-auth'

ctx.plugin(MessagesAuth)
```

See [`src/index.ts`](src/index.ts) for `routeKind`, `candidates`, `authorize`, and `MessagesAuthError`, and [`src/types.ts`](src/types.ts) for host-only credential binding types (`./types`).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Separating credential selection from HTTP wire serialization lets routes accept environment variables or stored secrets transparently while guaranteeing secret values stay strictly host-local: `./types` explicitly forbids exposing `MessagesAuthorization` headers across Remote boundaries or log emitters.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `MessagesAuth` (`ctx.messagesAuth`), `MessagesAuthError`, `routeKind`, `candidates`, `authorize` |
| [`src/types.ts`](src/types.ts) | Host-only credential kinds, destination bindings, and header authorization DTOs (`./types`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`llm/`](../README.md) — group overview of LLM provider adapters and auth.
- [`@game-agent/llm-messages-api-key`](../llm-messages-api-key/README.md) — route plugin consuming `ctx.messagesAuth`.
- [`@game-agent/credentials`](../../credentials/credentials/README.md) — underlying credential storage seam.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/messages-auth` resolves outbound HTTP request authentication headers strictly on the host side without modifying prompts or tools.

#### KV Cache effect

This package touches only HTTP authorization headers, so it has zero effect on model KV Cache prefixes.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Credential resolution enforces host-only isolation and configured peers:

- `MessagesAuthorization` payloads carry raw secrets and must never be forwarded across Remote RPCs or telemetry logs.
- Expects host environment/credential peers (`credentials`, `launch-environment`) when resolving stored or env-backed keys.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
