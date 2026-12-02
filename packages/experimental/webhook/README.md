---
description: "Fire-and-forget webhook rule runtime (ctx.webhookRuntime) that dispatches authenticated deliveries to trusted rules and creates workspace-backed sessions from their requests."
kind: "package-reference"
---

# @game-agent/webhook

English | [中文](README.zh.md)

## Summary

`@game-agent/webhook` provides `ctx.webhookRuntime`, a fire-and-forget rule runtime for authenticated webhook deliveries. Trusted code registers rules by provider kind; `dispatch()` snapshots a delivery, starts every matching rule, and returns before any rule settles. A rule returns `null` or one session request, and the runtime then creates a root session in a workspace, mounts the requested agent preset, applies the permission preset and title, and sends the prompt. It keeps no execution records, retries, or deduplication. Choose it as the provider-neutral layer under an HTTP adapter such as `@game-agent/webhook-github`.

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

Mount the runtime in a Host composition that provides `ctx.agents`, `ctx.agentDefaultModel`, `ctx.agentPresets`, `ctx.permissionPresets`, `ctx.sessionTitle`, and `ctx.workspaceRegistry`. Adapters inject `webhookRuntime` and call `dispatch()` with a verified delivery; rule plugins inject `webhookRuntime` and call `register()`.

### When to choose it

Choose `@game-agent/webhook` when external events should start agent sessions without any caller waiting for the result. Pair it with an adapter that authenticates requests, such as [`@game-agent/webhook-github`](../webhook-github/README.md), whose [example rule](../webhook-github/examples/github-review/github-ready-review-rule.mjs) shows a complete registration. Do not choose it when deliveries need status records, retries, deduplication, or completion results; the runtime has none of them.

### Minimal configuration

```yaml
- id: webhook-runtime
  name: '@game-agent/webhook'
```

The runtime declares no `Config`. `register()` takes a `WebhookRule`:

| Field | Type | Description |
|---|---|---|
| `id` | `WebhookRuleId` | Non-empty rule id; registering an id that is already registered throws |
| `kind` | `string` | Non-empty provider kind the rule receives, such as `github` |
| `run(delivery, signal)` | function | Returns one `WebhookSessionRequest`, `null` for no action, or a promise of either; `signal` aborts when the registration or the runtime is disposed |

A non-null result must be a `WebhookSessionRequest`:

| Field | Type | Required | Description |
|---|---|---|---|
| `workspacePath` | `string` | yes | Absolute path of an existing local directory; the runtime resolves or creates its workspace |
| `title` | `string` | yes | Non-empty session title |
| `prompt` | `string` | yes | Non-empty initial text prompt |
| `agentPreset` | `string` | yes | Agent preset mounted on the new agent |
| `permissionPreset` | `string` | yes | Permission preset applied before the prompt is admitted |
| `model` | `WebhookModelSelection` | no | `{ provider, model, maxTokens? }`; `maxTokens` must be a positive safe integer; when omitted, the current default selection is used, including reasoning effort |

[`src/types.ts`](src/types.ts) defines `VerifiedWebhookDelivery`, `WebhookRule`, and `WebhookSessionRequest`; [`src/brand.ts`](src/brand.ts) defines the `WebhookRuleId`, `WebhookSourceId`, and `WebhookDeliveryId` brands and their constructor functions.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how a delivery becomes a session; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`WebhookRuntime` is the default `Service` export, registered as `ctx.webhookRuntime`. `register()` validates `id`, `kind`, and `run`, stores the rule inside a `ctx.effect`, and returns an awaitable disposer that hides the rule, aborts its `AbortController`, and waits until its active invocations settle. Unloading the runtime disposes every registration the same way and refuses later `register()` and `dispatch()` calls.

`dispatch()` throws synchronously when the runtime is closing or the delivery is malformed: `kind`, `source`, and `deliveryId` must be non-empty strings, `receivedAt` must be a non-negative safe integer, and the whole delivery must be lossless JSON. It shares one deep-frozen snapshot with every rule whose `kind` matches and starts each invocation independently. A failing rule or session creation is logged with `ctx.logger.warn`, naming the provider, source, delivery, and rule; failures after disposal are logged at debug level. Sibling rules are unaffected, and a repeated delivery invokes its rules again.

[`src/session.ts`](src/session.ts) validates the whole request before any side effect, then resolves the permission preset, resolves the agent preset and holds its preset scope, and calls `ctx.workspaceRegistry.create(workspacePath)`. It creates an agent with session id `webhook-<UUID>`, the workspace path as `cwd`, and the agent preset mounted during setup, attaches the session to the workspace, sets the permission preset, renames the session through `ctx.sessionTitle`, and queues the prompt with `agent.followup()`. A failure after the agent exists detaches the session if it was attached and disposes the agent; rollback failures are logged without replacing the original error. Cancellation is honored until the prompt is admitted; from then on the agent follows normal session behavior under the runtime's context.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `WebhookRuntime` service: rule registry, delivery snapshot, dispatch, and teardown |
| [`src/session.ts`](src/session.ts) | Request validation and the workspace-backed session creation sequence with rollback |
| [`src/types.ts`](src/types.ts) | Delivery, rule, session request, and model selection types, the `WebhookEventMap` extension point, and the `webhook` message source declaration |
| [`src/brand.ts`](src/brand.ts) | Branded rule, source, and delivery ids |
| [`tests/runtime.spec.ts`](tests/runtime.spec.ts) | Dispatch, isolation, registration, disposal, and repeated-delivery tests |
| [`tests/session.spec.ts`](tests/session.spec.ts) | Creation order, model selection, validation, rollback, and cancellation tests |
| [`tests/loader-composition.spec.ts`](tests/loader-composition.spec.ts) | Loader composition with an effect-scoped rule |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/experimental/`](../README.md) — group overview of the opt-in experimental plugins.
- [`@game-agent/webhook-github`](../webhook-github/README.md) — signed GitHub HTTP adapter that dispatches `github` deliveries.
- [`@game-agent/workspace`](../../workspace/workspace/README.md) — `ctx.workspaceRegistry`, which resolves the workspace and attaches the session.
- [`@game-agent/agent-preset-registry`](../../preset/agent-preset-registry/README.md) — `ctx.agentPresets`, which resolves and mounts the requested agent preset.
- [`@game-agent/permission-presets`](../../interaction/permission-presets/README.md) — `ctx.permissionPresets`, which resolves and applies the requested permission preset.

-----

<a id="model-experience"></a>
## Model Experience

### Webhook-created sessions

#### What the model sees

The runtime registers no tool and no system prompt section. A session it creates is an ordinary root session running the requested agent preset, and its first user message is the rule's `prompt` text. That message carries a `webhook` message source with the provider, source, delivery id, rule id, `form: 'notice'`, and the summary `<kind> webhook handled by <rule id>`, bounded to 120 characters.

#### Token effect

The created session pays for the prompt text, whose length the rule decides; other sessions are unaffected.

#### KV Cache effect

Other sessions' request prefixes are unchanged; each created session builds its own prefix from the agent preset's composition.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current behavior verified in [`src/index.ts`](src/index.ts) and [`src/session.ts`](src/session.ts):

- Session creation is the only built-in action.
- The runtime keeps no execution records and has no retries, delivery-id deduplication, or completion events; a repeated delivery creates another session, and callers cannot learn whether a session finished.
- Rule and session-creation failures appear only in the log; the adapter has already answered its caller.
- Rules are trusted same-process code; the runtime does not isolate `run()`.
- `workspacePath` must be absolute; a relative path fails the invocation before any side effect.
- Disposing a rule aborts and waits for its in-flight invocations, but a session whose prompt was already admitted keeps running.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
