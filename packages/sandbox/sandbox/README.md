---
description: "Abstract ctx.sandbox Service Definition, SandboxMode policy types, writable-root derivation, escalation helpers, and runner-failure classifiers."
kind: "package-reference"
---

# @game-agent/sandbox

English | [中文](README.zh.md)

## Summary

`@game-agent/sandbox` defines the `SandboxProvider` service (`ctx.sandbox`) and shared confinement vocabulary for running subprocesses under per-call file-effect policies (`read-only` or `workspace-write`). Alongside the abstract `confine(argv, policy)` contract, it owns shared writable-root derivation (`writableRoots`, `workspaceWritableRoots`), the fail-closed user-approval escalation flow (`approveEscalation`), model-facing denial markers (`sandboxDenialMarker`, `escalationHintMarker`), and runner stderr classifiers (`classifyRunnerFailure`, `isRunnerSpawnFailure`, `matchesSignature`). Mount a provider such as `@game-agent/sandbox-local` to supply `ctx.sandbox`. It governs host file effects only, leaving network and process isolation to containers or remote execution seams.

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

Depend on `@game-agent/sandbox` when implementing a `SandboxProvider` backend, consuming `ctx.sandbox` from a subprocess or shell executor, or enforcing consistent writable roots and escalation errors in tool families.

### When to choose it

Use `@game-agent/sandbox` as the shared contract boundary between policy resolution (`@game-agent/sandbox-policy`), tool escalation (`@game-agent/tool-bash`, `@game-agent/tool-fs`), and OS confinement providers (`@game-agent/sandbox-local`). For profile deployments, mount `@game-agent/sandbox-local` and `@game-agent/sandbox-policy` rather than this abstract seam alone.

### Minimal configuration

`@game-agent/sandbox` exports an abstract `Service` subclass (`super(ctx, 'sandbox')`) with no plugin `Config`. Concrete providers subclass `SandboxProvider` and implement `confine()`:

```ts
import type { Context } from '@game-agent/kernel'
import SandboxProvider, { type ConfinedArgv, type SandboxPolicy } from '@game-agent/sandbox'

export class CustomSandboxProvider extends SandboxProvider {
  constructor(ctx: Context) {
    super(ctx)
  }

  async confine(argv: readonly string[], _policy: SandboxPolicy): Promise<ConfinedArgv> {
    return { argv: ['my-runner', '--', ...argv], enforcement: 'full', denialSignatures: [], runnerFailureRules: [] }
  }
}
```

See [`src/index.ts`](src/index.ts), [`src/escalation.ts`](src/escalation.ts), [`src/roots.ts`](src/roots.ts), and [`src/diagnostics.ts`](src/diagnostics.ts) for exact error codes (`SANDBOX_UNAVAILABLE`, `SANDBOX_PREPARATION_ERROR_CODES`, `SANDBOX_ESCALATION_ERROR_CODES`) and helper contracts.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The package centralizes the invariants that every sandbox provider and tool family must share so denial semantics, escalation prompts, and writable paths never diverge.

### Design concept

- **Per-call confinement seam**: `SandboxProvider.confine(argv, policy, signal)` receives a resolved `SandboxPolicy` (`mode: 'read-only' | 'workspace-write'`, `workspaceRoot`, optional `additionalWritableRoots`, optional `sessionId`) and returns `ConfinedArgv` with `enforcement` (`'full' | 'partial'`), backend-specific `denialSignatures`, and structured `runnerFailureRules`.
- **Canonical writable-root derivation**: [`src/roots.ts`](src/roots.ts) computes `workspaceWritableRoots()` (canonical `workspaceRoot` plus physical, non-symlinked `additionalWritableRoots`) and `writableRoots()` (adding canonical `/tmp` and `os.tmpdir()`) so `@game-agent/fs-sandbox` and process sandboxes agree on `workspace-write` boundaries.
- **Escalation choreography**: [`src/escalation.ts`](src/escalation.ts) validates `sandbox_permissions` + `justification` pairs, restricts widening strictly via `WIDER_MODES`, requests one-shot user approval through structural `EscalationApprover`, and formats identical `sandboxDenialMarker` / `escalationHintMarker` lines across tool families.
- **Failure attribution**: [`src/diagnostics.ts`](src/diagnostics.ts) separates executable spawn failures (`isRunnerSpawnFailure`) and runner stderr fatal signatures (`classifyRunnerFailure`) from genuine child denials (`matchesSignature`).

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SandboxProvider` service class, policy types, `SandboxUnavailableError`, `SandboxPreparationError` |
| [`src/escalation.ts`](src/escalation.ts) | `approveEscalation()`, `validateEscalationArgs()`, denial/hint markers, and `SandboxEscalationError` |
| [`src/roots.ts`](src/roots.ts) | `canonicalPath()`, `workspaceWritableRoots()`, `writableRoots()`, and `SandboxInvalidRootError` |
| [`src/diagnostics.ts`](src/diagnostics.ts) | `isRunnerSpawnFailure()`, `classifyRunnerFailure()`, and `matchesSignature()` |
| [`src/locales.ts`](src/locales.ts) | Localized `escalationDisplayReason()` prompts across supported locales |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Sandbox Group Overview](../README.md) — compares all packages in the `sandbox/` group.
- [`@game-agent/sandbox-local`](../sandbox-local/README.md) — concrete `SandboxProvider` implementation for Linux, macOS, and Windows.
- [`@game-agent/sandbox-policy`](../sandbox-policy/README.md) — resolves `SandboxExecutionPolicy` per session and injects model policy context.
- [`@game-agent/fs-sandbox`](../../fs/fs-sandbox/README.md) — shares `writableRoots()` for in-process filesystem fencing.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-bash`, `@game-agent/tool-pwsh`, and `@game-agent/tool-fs`: this package supplies `sandboxPermissionsDescription`, `sandboxDenialMarker`, `escalationHintMarker`, and `ESCALATION_TARGETS` that tool schemas and error outputs present to the model.

#### KV Cache effect

None directly; the package adds no prompt sections or tool declarations on its own.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/roots.ts`](src/roots.ts):

- Provides only the abstract `SandboxProvider` class; a concrete provider such as `@game-agent/sandbox-local` is required to confine commands at runtime.
- `SandboxMode` governs host file effects only (`read-only`, `workspace-write`, `danger-full-access`); network isolation and process visibility are outside the contract.
- `additionalWritableRoots` entries must be existing physical non-symlinked directories (`SandboxInvalidRootError` rejects missing or symlinked directories), and Windows process confinement ignores extra writable roots.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
