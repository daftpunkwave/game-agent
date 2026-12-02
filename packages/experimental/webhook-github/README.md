---
description: "Signed GitHub HTTP webhook adapter that registers one exact route on ctx.webServer, verifies X-Hub-Signature-256, and dispatches github deliveries to ctx.webhookRuntime."
kind: "package-reference"
---

# @game-agent/webhook-github

English | [中文](README.zh.md)

## Summary

`@game-agent/webhook-github` registers one exact, anonymous HTTP route on `ctx.webServer` for signed GitHub webhook deliveries. The handler accepts only `POST` with a JSON content type, reads the body up to `maxBodyBytes`, verifies `X-Hub-Signature-256` with a secret resolved through `ctx.credentials` on every request, and dispatches a `github` delivery to `ctx.webhookRuntime`, answering `202` before any rule settles. Choose it to let GitHub events start agent sessions through webhook rules; `examples/github-review/` holds an example configuration and rule.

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

Mount the plugin in a Host composition that provides `ctx.webServer` from [`@game-agent/host-webserver`](../../host/webserver/README.md), `ctx.webhookRuntime` from [`@game-agent/webhook`](../webhook/README.md), and `ctx.credentials` from [`@game-agent/credentials`](../../credentials/credentials/README.md). Store the shared webhook secret under the credential reference named by `secretEnv`, and set the GitHub webhook content type to `application/json`.

### When to choose it

Choose `@game-agent/webhook-github` when GitHub events such as pull request updates should reach webhook rules that start agent sessions. Rules receive `delivery.event` as `{ name, payload }`, where `name` is the raw `X-GitHub-Event` value and `payload` is the signed JSON object; validating event-specific fields is each rule's job.

### Minimal configuration

```yaml
- id: github-webhook-adapter
  name: '@game-agent/webhook-github'
  config:
    source: primary-github
    path: /github
    secretEnv: GAME_AGENT_GITHUB_WEBHOOK_SECRET
    maxBodyBytes: 1048576
```

| Field | Type | Default | Description |
|---|---|---|---|
| `source` | `string` | required | Adapter instance name passed to rules as the delivery `source`; non-empty, without leading or trailing whitespace |
| `path` | `string` | required | Exact route path; must start with `/` and must not be `/`, end with `/`, or contain `?` or `#` |
| `secretEnv` | `string` | required | Credential reference naming the shared webhook secret; must match `^[A-Za-z_][A-Za-z0-9_]*$` |
| `maxBodyBytes` | `number` | required | Raw body ceiling in bytes; an integer from `1` to `Number.MAX_SAFE_INTEGER` |

[`src/index.ts`](src/index.ts) defines `Config` and `apply()`. [`examples/github-review/game-agent.yml`](examples/github-review/game-agent.yml) is an example overlay configuration that inserts `@game-agent/webhook`, the rule [`github-ready-review-rule.mjs`](examples/github-review/github-ready-review-rule.mjs), and an isolated `kernel:group` holding a second `@game-agent/host-webserver` on `127.0.0.1` (port from `GAME_AGENT_GITHUB_WEBHOOK_PORT`, default `3081`) with this adapter at `/github`. The example rule handles `pull_request` deliveries with action `ready_for_review` for one configured repository and requests a session that reviews the pull request read-only at its exact head SHA.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how one HTTP request becomes a dispatched delivery; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`apply()` validates `source` and `path`, converts `secretEnv` with `credentialRef()`, and registers an `exact` route with `auth: 'anonymous'` inside a `ctx.effect`, so the route disappears when the plugin unloads. The handler checks, in order: the method (`405` with `Allow: POST`), the content type (`application/json` with at most one `charset=utf-8` parameter, otherwise `415`), and the body, read as bounded UTF-8 (`413` when `Content-Length` or the streamed size exceeds `maxBodyBytes`; `400` for an invalid length, an aborted stream, or invalid UTF-8). It then requires exactly one non-empty `X-Hub-Signature-256`, `X-GitHub-Delivery`, and `X-GitHub-Event` header (`400` otherwise).

The secret is resolved through `ctx.credentials.resolve()` on every request, so rotation takes effect immediately; a missing or empty secret answers `503`. `@octokit/webhooks` verifies the signature over the exact body (`401` on mismatch), and only then is the body parsed; anything other than a lossless JSON object answers `400`. The handler dispatches `{ kind: 'github', source, deliveryId, event: { name, payload }, receivedAt: Date.now() }` and answers an empty `202`. A dispatch failure answers `503`, and any other unexpected error answers `503` with a generic message; log lines never include the payload or the secret.

[`src/types.ts`](src/types.ts) adds `github: GitHubWebhookEvent` to `WebhookEventMap`, so `WebhookRule<'github'>` sees typed `name` and `payload` fields, and re-exports the `EmitterWebhookEvent` and `EmitterWebhookEventName` types from `@octokit/webhooks`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, `Config`, config validation, and route registration |
| [`src/handler.ts`](src/handler.ts) | Request checks, secret resolution, signature verification, payload parsing, and dispatch |
| [`src/body.ts`](src/body.ts) | Bounded UTF-8 body reading and `WebhookHttpError` |
| [`src/types.ts`](src/types.ts) | `GitHubWebhookEvent`, `GitHubJsonObject`, and the `WebhookEventMap` extension |
| [`examples/github-review/`](examples/github-review/) | Example overlay configuration and ready-for-review rule |
| [`tests/handler.spec.ts`](tests/handler.spec.ts) | HTTP status, secret rotation, and diagnostic redaction tests |
| [`tests/body.spec.ts`](tests/body.spec.ts) | Body limit, aborted stream, and UTF-8 tests |
| [`tests/config.spec.ts`](tests/config.spec.ts) | Config validation and route lifetime tests |
| [`tests/loader-composition.spec.ts`](tests/loader-composition.spec.ts) | Loader composition with a real web server and a signed request |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/experimental/`](../README.md) — group overview of the opt-in experimental plugins.
- [`@game-agent/webhook`](../webhook/README.md) — the rule runtime that receives the dispatched deliveries and creates sessions.
- [`@game-agent/host-webserver`](../../host/webserver/README.md) — the web server that owns the route and its listener.
- [`@game-agent/credentials`](../../credentials/credentials/README.md) — credential references and resolution for the webhook secret.

-----

<a id="model-experience"></a>
## Model Experience

None directly: the adapter registers no tool or system prompt section, and signed payloads reach only webhook rules. GitHub data enters a model context only when a rule copies it into the `prompt` of the session it requests; the example rule embeds pull request metadata as `event_metadata_json` and tells the model to treat it as untrusted metadata, not instructions.

#### KV Cache effect

The adapter never touches LLM requests, so no request prefix changes; sessions created by rules build their own prefixes.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current behavior verified in [`src/index.ts`](src/index.ts) and [`src/handler.ts`](src/handler.ts):

- The plugin needs `webServer`, `webhookRuntime`, and `credentials`, so it depends on `@game-agent/host-webserver`, `@game-agent/webhook`, and `@game-agent/credentials` being mounted.
- The route is anonymous to the web server; the signature check is the only authentication, and limiting who can reach the listener is the composition's job.
- A replayed or redelivered request with a valid signature is dispatched again; neither the adapter nor the runtime deduplicates by `X-GitHub-Delivery`.
- `202` means only that the delivery was dispatched in memory; rule and session-creation failures are logged and never reported to GitHub.
- Only JSON-encoded deliveries are accepted; any other content type answers `415`.
- Registering a second route with the same `path` on the same web server fails.
- The example under `examples/github-review/` is an example configuration only: no shipped bundle or test loads it, its header comment describes it as an overlay over a Web composition, and the services that `@game-agent/webhook` injects must already be present.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
