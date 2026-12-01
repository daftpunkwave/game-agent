---
description: "Provider-routed LLM retry policy plugin persisting durable retry state across transient model failures in agent-loop sessions."
kind: "package-reference"
---

# @game-agent/llm-retry

English | [中文](README.zh.md)

## Summary

`@game-agent/llm-retry` attaches durable transient-failure retry handling to the `@game-agent/agent` request recovery hook (`inject = ['agents', 'sessionProjections']`). It reads each provider's `RetryPolicy` via `ctx.llm`, tracks active retry attempts (`llmRetry` session projection keyed by branded `RetryId`), schedules jittered backoff waits safely across reloads, and refuses `retryPolicy` keys in its own plugin config.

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

Mount `@game-agent/llm-retry` in agent-loop profiles so transient rate limits, connection drops, or retryable `LlmFailure` codes recover cleanly without restarting the whole turn. Configure per-provider `retryPolicy` settings on individual provider plugins rather than on this row.

### Minimal configuration

`@game-agent/llm-retry` (`name = 'llm-retry'`) rejects any unknown config keys (including `retryPolicy`) in [`src/index.ts`](src/index.ts):

```yaml
- id: llm-retry
  name: '@game-agent/llm-retry'
  config: {}
```

See [`src/index.ts`](src/index.ts) for validation rules and [`src/types.ts`](src/types.ts) for `LlmRetryEventData` and `LlmRetryStartedEventData` (`./types`).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

By delegating retry rules to `ctx.llm.providerRetryPolicy(...)`, retry cadence matches each provider route (`normal` capped retries or `always` infinite backoff with jitter). Registering the `llmRetry` session projection makes every scheduled retry durable in the session log before the cancellable sleep starts, resetting state cleanly on `step/start` or `turn/end`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin `apply` (`name = 'llm-retry'`), empty `Config` guard, recovery hook, projection setup |
| [`src/brand.ts`](src/brand.ts) | Branded `RetryId` attempt chain identifier |
| [`src/types.ts`](src/types.ts) | `LlmRetryEventData` and `LlmRetryStartedEventData` session event augmentation (`./types`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`llm/`](../README.md) — group overview of LLM runtime and retry plugins.
- [`@game-agent/llm`](../llm/README.md) — owns `RetryPolicySchema`, `LLM_FAILURE_CODES`, and per-provider `providerRetryPolicy`.
- [`@game-agent/agent-loop`](../../core/agent-loop/README.md) — agent loop executing the recovery extension point.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, by re-issuing identical failed requests transparently so temporary provider errors do not terminate turns or append broken error turns into history.

#### KV Cache effect

Retries replay the exact failed request payload and headers unchanged, maximizing KV Cache reuse across retry attempts.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Policy configuration and runtime hooks follow strict boundaries:

- Rejects any keys in plugin `Config` (`llm-retry: retryPolicy belongs under each provider configuration`).
- Requires `ctx.agents` and `ctx.sessionProjections` to track and resume retry chains; only covers `@game-agent/agent-loop` recovery, not standalone `DecisionEngine` single-shot calls.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
