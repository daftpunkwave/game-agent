---
description: "LocalSandboxProvider implementing ctx.sandbox across Linux (bwrap/Landlock), macOS (Seatbelt), and Windows (ACL restricted-token runner)."
kind: "package-reference"
---

# @game-agent/sandbox-local

English | [中文](README.zh.md)

## Summary

`@game-agent/sandbox-local` implements `ctx.sandbox` (`LocalSandboxProvider`) to confine local subprocesses under `read-only` or `workspace-write` policies. It selects a platform runner chain (`bwrap` then `landlock-run` on Linux, `sandbox-exec` Seatbelt on macOS, or the `windows-acl` runner on Windows), probes multi-candidate chains once per lifetime, or runs an explicit `runnerCommand` override. On Windows, it materializes standing per-workspace ACL grants and revocable per-session private temp capabilities, plus registers the `diagnose-windows-sandbox-acl` skill. Missing or failing runners fail closed with `SandboxUnavailableError` or `SandboxPreparationError` rather than running unconfined.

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

Mount `@game-agent/sandbox-local` in any local profile or kernel context that requires `ctx.sandbox`.

### When to choose it

Mount `@game-agent/sandbox-local` when subprocesses and shell tools run directly on the local host OS. Replace it with a container, microVM, or remote sandbox provider when commands execute off-host or require network and process-namespace isolation beyond host file confinement.

### Minimal configuration

`@game-agent/base` mounts `@game-agent/sandbox-local` with empty default settings so platform auto-selection runs automatically; override `runnerCommand` only with matching `runnerFailureSignatures`:

```yaml
- id: sandbox
  name: '@game-agent/sandbox-local'
```

| Field | Type | Default | Description |
|---|---|---|---|
| `runnerCommand` | `string[]` | `[]` | Custom wrapper argv prefix replacing platform chain selection and probing; asserts `'full'` enforcement and appends `bwrap`-compatible profile flags. |
| `runnerFailureSignatures` | `string[]` | `[]` | Single-line case-insensitive stderr substrings identifying runner failure before command launch; required when `runnerCommand` is non-empty and rejected when empty. |
| `probeTimeoutMs` | `number` | `5000` | Positive finite timeout in milliseconds for each one-time runner probe. |

See [`src/index.ts`](src/index.ts) and [`src/profiles.ts`](src/profiles.ts) for `Config`, `SandboxInternals`, and platform profile builders.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

`LocalSandboxProvider` caches the selected platform runner once and stamps backend-specific `denialSignatures` and `runnerFailureRules` onto every `ConfinedArgv`. An unbuilt Windows runner launch pins its tsx loader, workspace source export condition and TypeScript configuration independently of target cwd and environment; a built JavaScript runner keeps plain-Node resolution. A runner export resolved to an existing TypeScript source is never treated as built merely because the file exists.

### Design concept

- **Platform chains and probing**: `PLATFORM_CHAINS` defines `linux: ['bwrap', 'landlock']`, `darwin: ['seatbelt']`, and `win32: ['windows-acl']`; single-candidate chains skip probing and use `STATIC_ENFORCEMENT`, while Linux probes `bwrap` first (`'full'`) and falls back to `@game-agent/native-system/landlock-run` (`'full'` or ABI-reported `'partial'`).
- **Profile generation**: [`src/profiles.ts`](src/profiles.ts) builds read-only root binds plus `--tmpfs /tmp` and `workspaceWritableRoots()` for `bwrap`, `landlockGrantArgs` for Landlock, and SBPL `(deny file-write*)` plus `writableRoots()` subpaths for Seatbelt.
- **Windows ACL lifecycle**: For session-owned `workspace-write` calls on `win32`, `materializeAclGrant()` checks `isTempRootInsideWorkspace`, applies a standing `workspaceWriteSid` grant once per workspace (`AclWriteGrant`), creates a per-session random temp directory with `tempWriteSid`, and passes `--write-sid` + `--temp-write-sid` to `@game-agent/sandbox-windows-acl/runner`; fiber disposal revokes temp ACEs and removes temp directories while leaving standing workspace ACEs as a reuse cache.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `LocalSandboxProvider`, `Config`, platform probing, Windows ACL grant management, and fail-closed `confine()` |
| [`src/profiles.ts`](src/profiles.ts) | `bwrapProfileArgs()`, `landlockProfileArgs()`, and `seatbeltProfileArgs()` builders |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Sandbox Group Overview](../README.md) — overview of the sandbox seam, policy, and platform providers.
- [`@game-agent/sandbox`](../sandbox/README.md) — `SandboxProvider` seam, `SandboxUnavailableError`, and `SandboxPreparationError`.
- [`@game-agent/sandbox-windows-acl`](../sandbox-windows-acl/README.md) — Windows `WRITE_RESTRICTED` token, runner, and ACL diagnosis skill used on `win32`.
- [`@game-agent/sandbox-policy`](../sandbox-policy/README.md) — resolves per-call `SandboxExecutionPolicy` consumed by callers of `ctx.sandbox`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/subprocess`, `@game-agent/shell`, and (on Windows) `registerAclDiagnosisSkill`: `LocalSandboxProvider` wraps spawned tool commands and registers the bundled `diagnose-windows-sandbox-acl` skill when `ctx.skills` is available and `runnerCommand` is unset.

#### KV Cache effect

None on non-Windows platforms or when `ctx.skills` is absent; on Windows with `ctx.skills` mounted and no custom `runnerCommand`, registering `diagnose-windows-sandbox-acl` adds one static bundled skill summary to the skill catalog.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts):

- Unsupported platforms without an entry in `PLATFORM_CHAINS` (and without `runnerCommand`) fail closed with `SandboxUnavailableError` (`SANDBOX_UNAVAILABLE`).
- On Windows (`win32`), `windows-acl` enforcement is always `'partial'`: reads, network, and process visibility stay unconfined, NTFS hard links can alias granted workspace files, `additionalWritableRoots` are ignored for confined subprocesses, and `tmpdir()` inside the workspace throws `SANDBOX_INVALID_TEMP_ROOT`.
- On macOS and Linux Landlock older kernels, `sandbox-exec` is marked deprecated by Apple and older Landlock ABIs report `'partial'` enforcement on stderr.
- Setting `runnerCommand` requires non-empty single-line `runnerFailureSignatures` and assumes `bwrap`-compatible profile arguments.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
