---
description: "API-key authentication and credential-gated model discovery plugin mounting the Messages adapter onto ctx.llm."
kind: "package-reference"
---

# @game-agent/llm-messages-api-key

English | [中文](README.zh.md)

## Summary

`@game-agent/llm-messages-api-key` registers an API-key-authenticated Messages API provider route onto `ctx.llm` (`inject = ['llm', 'messagesAuth']`). Extending `@game-agent/llm-messages`'s `Config` with `apiKeyEnv` (defaulting to `MODEL_API_KEY`), it authorizes outbound requests through `ctx.messagesAuth` and exposes credential-gated model discovery cleanly.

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

Mount `@game-agent/llm-messages-api-key` in profile configurations (such as `@game-agent/base`) whenever connecting `ctx.llm` to an Anthropic Messages-compatible endpoint authenticated by an API key (`MODEL_API_KEY` or stored credential reference).

### Minimal configuration

`@game-agent/llm-messages-api-key` merges `messagesConfigFields` with `apiKeyEnv` (`default: 'MODEL_API_KEY'`) in [`src/config.ts`](src/config.ts); `baseURL` comes either from config or `$MODEL_BASE_URL`:

```yaml
- id: llm-messages
  name: '@game-agent/llm-messages-api-key'
  config:
    baseURL: https://api.anthropic.com
    apiKeyEnv: MODEL_API_KEY
```

| Field | Default | Purpose |
|---|---|---|
| `apiKeyEnv` | `'MODEL_API_KEY'` | Volatile credential or environment variable name resolved via `ctx.messagesAuth` |
| `allowUnconfigured` | `false` | Exposes settings before an endpoint is supplied. The route joins the runtime once an endpoint is configured |
| `baseURL` | `$MODEL_BASE_URL` | Messages endpoint URL (one of config `baseURL` or `$MODEL_BASE_URL` must be set at request time) |
| `models` / `thinking` / `retryPolicy` | See `@game-agent/llm-messages` | Full request, image, and retry tuning inherited from `messagesConfigFields` |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Calling `apply(ctx, config)` resolves `plainOptions(config)` against the profile launch environment, validates config at mount time, binds API-key authorization through `ctx.messagesAuth` (which keeps secrets out of plugin config dumps), and calls `registerMessagesProvider` (`@game-agent/llm-messages`) under the plugin entry ID (`messages` in default profiles).

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin `apply` (`name = 'llm-messages-api-key'`), `inject = ['llm', 'messagesAuth']`, route registration |
| [`src/config.ts`](src/config.ts) | Extends `@game-agent/llm-messages` `Config` with volatile `apiKeyEnv` credential reference |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`llm/`](../README.md) — group overview of model routes and metering.
- [`@game-agent/llm-messages`](../llm-messages/README.md) — shared Messages wire protocol, SSE parser, and image limits.
- [`@game-agent/messages-auth`](../messages-auth/README.md) — request credential binding service.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, by authenticating and routing `ctx.llm` turns onto `@game-agent/llm-messages`; all wire prompt framing and vision accounting remain owned by `@game-agent/llm-messages`.

#### KV Cache effect

This plugin supplies credential headers and endpoint routing only; KV Cache behavior follows `@game-agent/llm-messages`.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Route initialization relies on configured credentials and environment inputs:

- Fails model calls with `INVALID_CREDENTIAL_CODE` when neither `ctx.credentials` nor the environment variable named by `apiKeyEnv` yields a valid key.
- Requires both `ctx.llm` and `ctx.messagesAuth` in the active profile.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
