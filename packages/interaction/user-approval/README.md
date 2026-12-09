---
description: "Fail-closed permission decision seam (ctx.approval) dispatching approval/request waterfalls with per-session policy overrides."
kind: "package-reference"
---

# @game-agent/user-approval

English | [中文](README.zh.md)

## Summary

`@game-agent/user-approval` provides `ApprovalService` (`ctx.approval`), the kernel seam gating privileged or destructive agent actions. It supports deployment-level `ask` vs `never` defaults (`Config.policy`), per-session overrides (`setApprovalPolicy` / `setPolicy`) backed by `ctx.sessionProjections`, scope-filtered `approval/request` waterfall dispatch that fails closed when no UI or policy listener grants permission, and an optional deadline (`Config.timeoutMs`) after which an unanswered request is withdrawn and denied. Each asked event carries a stable `requestId` that matches the durable audit record and survives Remote redelivery.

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

Mount `@game-agent/user-approval` whenever shell, filesystem, or external action tools ask for human confirmation before proceeding. Set `policy: never` in deterministic unattended runs or CI suites so prompts never block, or `policy: ask` when interactive UIs handle `approval/request`. Add `timeoutMs` when answerers may be absent for long periods, as on a long-lived host whose clients come and go, so an unanswered request cannot stall the agent.

### Minimal configuration

`@game-agent/user-approval` exports `ApprovalService` (`inject = ['sessionProjections']`) with `policy` defaulting to `'ask'` in [`src/index.ts`](src/index.ts):

```yaml
- id: approval
  name: '@game-agent/user-approval'
  config:
    policy: ask
    timeoutMs: 300000
```

| Field | Default | Purpose |
|---|---|---|
| `policy` | `'ask'` | Deployment default `ApprovalPolicy` (`'ask'` dispatches `approval/request`; `'never'` auto-rejects prompts cleanly) |
| `timeoutMs` | none | Milliseconds an `'ask'` request waits; on expiry the answerers' signal aborts and the request settles `'unavailable'`, so it is denied and never granted. Omitted means no deadline |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`ApprovalService` registers a durable session projection (`approvalStateDefinition`) so per-session policy switches (`ask` / `never`) replay identically across restarts. When `request()` evaluates an `ask` action, it emits `approval/request` via `@game-agent/scope`-filtered waterfall dispatch (`this: Scoped<Agent>`), granting only the specific requested action (`ApprovalRequestEvent`) and failing closed (`denied`) if no listener resolves it. `./types` keeps identifiers and events client-safe.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `ApprovalService` (`ctx.approval`), `Config` (`policy`, `timeoutMs`), `setPolicy`, `request` and its deadline, projection wiring |
| [`src/types.ts`](src/types.ts) | `ApprovalRequestId`, `ApprovalOutcome`, and scoped `approval/request` event (`./types`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`interaction/`](../README.md) — group overview of human interaction and permission controls.
- [`@game-agent/permission-presets`](../permission-presets/README.md) — pairs `user-approval` with `sandbox-policy` presets.
- [`@game-agent/scope`](../../core/scope/README.md) — isolates `approval/request` events per owning agent.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through tool rejection or approval results returned to the agent loop by tools calling `ctx.approval.request(...)`; this package emits no system prompt text or tools directly.

#### KV Cache effect

This service does not alter system prefixes or message formatting directly, so KV Cache reuse stays untouched until tool results reflect denial or approval outcomes.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Approval enforcement relies on strict fail-closed semantics:

- When `policy` is `'ask'` and no active listener handles `approval/request`, requests fail closed rather than allowing execution.
- A forwarding Remote gateway holds a request until a client answers; without `timeoutMs` such a request waits until the turn is cancelled. An expired deadline is recorded as `unavailable`, the same outcome as having no answerer.
- Requires `ctx.sessionProjections` to persist and replay per-session `approval/policy` overrides.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
