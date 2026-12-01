---
description: "Authorization seam (ctx.authorization): plugin-owned interactive credential flows with single-attempt per-key locking, neutral notice/prompt transport, and commit verification."
kind: "package-reference"
---

# @game-agent/authorization

English | [中文](README.zh.md)

## Summary

`@game-agent/authorization` provides `ctx.authorization` (`AuthorizationService`) for credentials that require human interaction such as opening a login URL, pasting a code, or choosing an account. Plugins register flows keyed by `CredentialKey` and drive whichever UI or CLI surface initiated `begin()`, while the seam enforces one active attempt per key and verifies that resolved flows actually commit a record to `ctx.credentials`. Choose this package when implementing OAuth/device flows or surfaces that host them. Requires `@game-agent/credentials` and does not manage credential storage or protocol specifics itself.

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

Provider plugins register an `AuthorizationFlow` on `ctx.authorization`, and UI or headless callers trigger attempts via `begin()` with an `AuthorizationInteraction` surface.

### When to choose it

Choose `@game-agent/authorization` whenever a credential cannot be supplied statically via configuration and needs human notices or prompts (`text`, `secret`, or `select`). Import `@game-agent/authorization/types` in browser/client code to inspect `AuthorizationEntry`, `AuthorizationNotice`, or `AuthorizationSettlement` without pulling Kernel service augmentations into the bundle. Headless profiles such as [`@game-agent/headless`](../../bundle/headless/README.md) disable this plugin when no interactive surface exists.

### Minimal configuration

Mount `@game-agent/authorization` alongside a `credentials` provider in a profile patch (it accepts no plugin configuration fields):

```yaml
- id: credentials
  name: '@game-agent/credentials-local'
- id: authorization
  name: '@game-agent/authorization'
```

Plugins register flows through `ctx.authorization.registerFlow(flow)` inside a fiber; see [`src/index.ts`](src/index.ts) for `AuthorizationService` and [`src/types.ts`](src/types.ts) for wire-safe prompt, notice, and settlement types.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains flow registration, concurrency locks, cancellation, and commit verification; caller usage is covered in [Use this package](#use-this-package).

### Design concept

`AuthorizationService` injects `['credentials']` and owns flow registration, per-key mutual exclusion, and outcome settlement while leaving protocol details to each plugin's `AuthorizationFlow`. Calling `registerFlow(flow)` stores the flow inside a `ctx.effect()` disposer so plugin teardown automatically cancels any in-flight attempt for that key. During `begin(request)`, the service claims the `running` slot for `request.key`, bridges `request.signal` and `cancel(key)` into an `AbortController` that stops aborting once `session.commit()` enters `ctx.credentials.modifyRecord()`, and subscribes to `credentials/record-updated` to confirm a commit occurred during that attempt (`NOT_COMMITTED` otherwise). Human rejections using `AuthorizationDeclinedError` (`code: 'DECLINED'`) and withdrawn signals both settle as `'cancelled'`, after which the key slot is released and `authorization/settled` fans out with contained listener error logging.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `AuthorizationService`, `AuthorizationError`, `AuthorizationDeclinedError`, and flow/session contracts |
| [`src/types.ts`](src/types.ts) | Client-safe `AuthorizationMethod`, `AuthorizationNotice`, `AuthorizationPrompt`, `AuthorizationOutcome`, and `AuthorizationEntry` types |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/credentials`](../credentials/README.md) — required `ctx.credentials` seam storing committed `CredentialRecord` values.
- [`@game-agent/credentials-local`](../credentials-local/README.md) — local file provider persisting `grant` and `api-key` records.
- [`@game-agent/base`](../../bundle/base/README.md) — mounts `authorization` in standard compositions while `headless` disables it.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/authorization` coordinates human-facing credential prompts and record commits outside model context and tool execution.

#### KV Cache effect

None; authorization notices, interactive prompts, and `authorization/settled` events never enter model prompts, tool schemas, or message history.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Current runtime boundaries enforced by `AuthorizationService`:

- One flow and one attempt per key: `registerFlow()` rejects duplicate keys with `DUPLICATE_FLOW`, and concurrent `begin()` calls for an active key reject with `ALREADY_IN_FLIGHT`.
- Uncooperative withdrawn flows remain orphaned: `begin()` settles immediately as `cancelled` on abort or `cancel()`, leaving any flow that ignores `session.signal` running detached without blocking the key.
- Mandatory commit verification: a flow whose `run()` resolves without emitting `credentials/record-updated` for its key (or whose record is deleted rather than stored) fails with `NOT_COMMITTED`.
- Once `session.commit()` starts writing to `ctx.credentials`, `cancel()` and signal aborts wait for the commit rather than cutting off the write mid-transaction.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
