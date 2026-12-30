---
description: "ctx.sandboxPolicy service resolving per-call sandbox mode, workspace root, extra writable roots, and cache-safe system-prompt context."
kind: "package-reference"
---

# @game-agent/sandbox-policy

English | [中文](README.zh.md)

## Summary

`@game-agent/sandbox-policy` provides `ctx.sandboxPolicy` (`SandboxPolicyService`), the shared home for deployment sandbox defaults, per-session `sandbox/mode` overrides, workspace roots, and additional writable directories. Before each model request, it injects the `sandbox:policy` context section into `ctx.systemPrompt` so the model knows the active file policy without mutating the static system prompt. On every tool call, filesystem and shell consumers call `ctx.sandboxPolicy.resolve({ session, mode })` to obtain the effective `SandboxExecutionPolicy` matching the session's replayable `sandbox/mode` log and working directory. Registered runtime writable roots are ephemeral and are not restored across restart or fork.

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

Mount `@game-agent/sandbox-policy` alongside `sessionProjections` so enforcing filesystem, bash, PowerShell, and terminal services share one resolved policy.

### When to choose it

Choose `@game-agent/sandbox-policy` in any runtime composition using `@game-agent/fs-sandbox`, `@game-agent/bash-sandbox`, `@game-agent/pwsh-sandbox`, or `@game-agent/api-terminal-controller`. It fails safe with `mode: 'read-only'` when unconfigured, so deployments requiring workspace writes must configure `mode: 'workspace-write'` or allow runtime switches via `setSandboxMode()`.

### Minimal configuration

`@game-agent/base` mounts `sandbox-policy` with `mode` and `workspaceRoot` evaluated from the launch environment; omitting `Config` fields falls back to `'read-only'` and `process.cwd()`:

```yaml
- id: sandbox-policy
  name: '@game-agent/sandbox-policy'
  config:
    mode: workspace-write
    workspaceRoot: !!js process.cwd()
```

| Field | Type | Default | Description |
|---|---|---|---|
| `mode` | `'read-only' \| 'workspace-write' \| 'danger-full-access'` | `'read-only'` | Deployment fallback mode when a session has no `sandbox/mode` event or call-level override. |
| `workspaceRoot` | `string` | `process.cwd()` | Absolute execution-world fallback root without NUL bytes for agentless calls or sessions lacking a directory. |
| `additionalWritableRoots` | `string[]` | `[]` | Extra absolute execution-world directories writable under `workspace-write` (ignored under `read-only` and Windows process sandboxes). |

See [`src/index.ts`](src/index.ts) and [`src/session-mode.ts`](src/session-mode.ts) for `Config`, `registerWritableRoot()`, `setSandboxMode()`, and `SANDBOX_MODES`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

`SandboxPolicyService` links durable per-session `sandbox/mode` events, dynamic `workingDirectory` lookups, and runtime-only writable root registrations into one `resolve()` call.

### Design concept

- **Precedence chain**: `resolve({ session, mode })` evaluates `request.mode` (approved one-shot escalation) > `overrideOf(session)` (latest `'sandbox/mode'` event folded by the `sandboxMode` projection) > `defaultMode`.
- **Workspace root resolution**: For a session, `sessionWorkspaceRoot()` reads `ctx.get('workingDirectory')?.get(session) ?? session.header.cwd ?? this.workspaceRoot`, validating absoluteness and absence of NUL bytes (`SandboxInvalidRootError`) without canonicalizing remote paths prematurely.
- **Ephemeral root grants**: `registerWritableRoot(session, directory)` attaches a `ctx.effect()`-bound entry in a `WeakMap<Session, Map<symbol, string>>`, isolating grants per session and cleaning up automatically on fiber disposal.
- **Prompt context injection**: When `ctx.systemPrompt` is available, `Service.init` registers `sandbox:policy` at order `SANDBOX_POLICY` rendering the resolved mode, workspace root, and any extra writable roots per request.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SandboxPolicyService`, `Config` schema, `sandboxMode` projection, and `sandbox:policy` context registration |
| [`src/session-mode.ts`](src/session-mode.ts) | `SessionEventMap['sandbox/mode']`, `SANDBOX_MODES`, and `setSandboxMode()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Sandbox Group Overview](../README.md) — compares the seam, policy service, and platform providers.
- [`@game-agent/sandbox`](../sandbox/README.md) — defines `SandboxExecutionPolicy`, `SandboxMode`, and `SandboxInvalidRootError`.
- [`@game-agent/sandbox-local`](../sandbox-local/README.md) — enforces resolved policies on local subprocesses.
- [`@game-agent/system-prompt`](../../core/system-prompt/README.md) — renders `sandbox:policy` dynamic runtime context.

-----

<a id="model-experience"></a>
## Model Experience

### sandbox:policy

#### What the model sees

Before each agent request when `ctx.systemPrompt` is composed, the model sees a runtime context line at `SANDBOX_POLICY` order stating the resolved mode (`read-only`, `workspace-write`, or `danger-full-access`), the JSON-escaped session `workspaceRoot` and any `additionalWritableRoots` (noting Windows process-confinement limits), and guidance to try available tools and follow any returned denial or escalation guidance.

#### Token effect

Adds one compact runtime context block per request (roughly 40–90 tokens depending on path lengths and extra writable roots) rather than duplicating policy rules inside tool descriptions.

#### KV Cache effect

Injected via `systemPrompt.context()` rather than mutating the static system prompt prefix, preserving system/tool prefix caching across sessions while keeping per-session mode/root changes inside the runtime context block.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/session-mode.ts`](src/session-mode.ts):

- `registerWritableRoot()` grants are strictly in-memory runtime registrations tied to the calling `Context` fiber and are not persisted in the session log; resumed or forked sessions must re-register extra roots.
- On Windows (`win32`), `additionalWritableRoots` apply to in-process filesystem tools only; sandboxed subprocesses ignore them.
- Passing a relative or NUL-containing `workspaceRoot` or `additionalWritableRoots` entry throws at plugin load, and a relative/NUL session `cwd` throws `SandboxInvalidRootError` (`SANDBOX_INVALID_ROOT`) during `resolve()`.
- `setSandboxMode()` validates the requested mode against `SANDBOX_MODES` before appending a `sandbox/mode` event, so invalid values do not change the session log.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
