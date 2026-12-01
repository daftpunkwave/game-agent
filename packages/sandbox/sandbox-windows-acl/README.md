---
description: "Windows ACL write-restriction sandbox library (WRITE_RESTRICTED token, capability SID grants, runner entry, and ACL diagnosis skill) consumed by sandbox-local."
kind: "package-library"
---

# @game-agent/sandbox-windows-acl

English | [中文](README.zh.md)

## Summary

`@game-agent/sandbox-windows-acl` implements Windows write-restriction sandboxing using Win32 `WRITE_RESTRICTED` tokens, Low mandatory integrity labels, and capability-SID directory ACL grants. Callers can instantiate `AclSandbox` directly, pre-materialize standing workspace and revocable temp grants via `AclWriteGrant`, invoke the standalone `./runner` CLI wrapper, or register the bundled `diagnose-windows-sandbox-acl` skill with `registerAclDiagnosisSkill()`. Every Win32 API failure throws `Win32Error` or `AggregateError` so children never spawn unconfined. It confines file writes only; reads, network access, and console isolation are outside Win32 restricted-token semantics.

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

Use `@game-agent/sandbox-windows-acl` inside `@game-agent/sandbox-local` (or Win32 sandbox test rigs) to prepare capability SIDs, apply directory DACLs, and spawn `WRITE_RESTRICTED` child processes.

### When to choose it

Choose this library on Windows (`win32`) when host subprocesses must be confined to `read-only` or `workspace-write` directory allowlists without containers or elevated privileges. Kernel deployments should mount `@game-agent/sandbox-local` rather than calling `AclSandbox` directly.

### Entry point

Construct `AclSandbox` with `AclSandboxOptions` (passing distinct `workspaceWriteSid()` and `tempWriteSid()` values for `workspace-write`), call `await sandbox.init()`, call `sandbox.spawn()`, wait for completion, and call `sandbox.dispose()` after children exit; Win32 API errors fail closed in `init()` and `spawn()`.

```ts
import { AclSandbox, tempWriteSid, workspaceWriteSid } from '@game-agent/sandbox-windows-acl'

const workspace = 'C:\\work\\project'
const tempDir = 'C:\\temp\\session-1'
const sandbox = new AclSandbox({
  mode: 'workspace-write',
  writableDirs: [workspace],
  tempDir,
  writeSid: workspaceWriteSid(workspace),
  tempWriteSid: tempWriteSid(tempDir),
})

await sandbox.init()
const child = sandbox.spawn({ command: 'cmd.exe', args: ['/c', 'echo ok'] })
const result = await child.wait()
sandbox.dispose()
```

See [`src/index.ts`](src/index.ts), [`src/runner.ts`](src/runner.ts), and [`src/grant.ts`](src/grant.ts) for `manageDacls: false` seam-managed reuse and the `./runner` argv contract.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The library loads Win32 `advapi32`/`kernel32` bindings through `koffi` layered on `@game-agent/win32-process` and checks every return status explicitly.

### Design notes

- **Capability SIDs and DACL reuse**: [`src/workspace-sid.ts`](src/workspace-sid.ts) derives a deterministic `S-1-4-x-y` `workspaceWriteSid` per canonical workspace path and a distinct `S-1-4-x-y-1` `tempWriteSid` per private temp path; [`src/acl.ts`](src/acl.ts) grants the capability write ACE, denies ambient `FILE_DELETE_CHILD` on `World`, sets a Low no-write-up label, and skips full-tree re-propagation when matching ACEs already stand.
- **Restricted token construction**: [`src/token.ts`](src/token.ts) builds `WRITE_RESTRICTED` + `DISABLE_MAX_PRIVILEGE` + `LUA_TOKEN` tokens containing the logon SID and `World` (dropping `Authenticated Users`, `INTERACTIVE`, and `LOCAL`) plus capability SIDs under `workspace-write`, sets Low integrity, and updates the token default DACL so piped stdio handles succeed.
- **Stand-alone runner (`./runner`)**: [`src/runner.ts`](src/runner.ts) accepts `--workspace`, `--temp`, `--mode`, optional `--write-sid` + `--temp-write-sid`, and `-- <argv>`, sets `TMP`/`TEMP` to the private temp dir, forwards control FDs when requested, mirrors full 32-bit exit codes, and prints `windows-acl-run: <detail>` with exit `127` on runner failure.
- **Bundled diagnosis skill**: [`src/acl-skill.ts`](src/acl-skill.ts) copies `assets/diagnose-windows-sandbox-acl/` to a private temp directory so PowerShell can execute the diagnostic script even from packed archives.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `AclSandbox` class and public library exports |
| [`src/runner.ts`](src/runner.ts) | `./runner` CLI wrapper used by `@game-agent/sandbox-local` |
| [`src/grant.ts`](src/grant.ts) | `AclWriteGrant` standing workspace and revocable temp ACE lifecycle |
| [`src/acl.ts`](src/acl.ts) | `grantWrite()`, `revokeWrite()`, `buildLowLabelAcl()`, and file-lock helpers |
| [`src/token.ts`](src/token.ts) | `createRestrictedToken()`, `restrictTokenIntegrity()`, and `setTokenDefaultDaclGrant()` |
| [`src/workspace-sid.ts`](src/workspace-sid.ts) | Deterministic `workspaceWriteSid()` and `tempWriteSid()` derivations |
| [`src/path-boundary.ts`](src/path-boundary.ts) | `isTempRootInsideWorkspace()`, `assertTempRootOutsideWorkspace()`, `assertPrivateTempDisjoint()` |
| [`src/spawn.ts`](src/spawn.ts) | Pipe and inherited-stdio Win32 child spawning wrappers |
| [`src/ffi.ts`](src/ffi.ts) | Lazy Win32 `koffi` bindings extending `@game-agent/win32-process` |
| [`src/win32-abi.ts`](src/win32-abi.ts) | Win32 access masks, SID constants, and struct offsets |
| [`src/acl-skill.ts`](src/acl-skill.ts) | `ACL_DIAGNOSIS_SKILL` and `registerAclDiagnosisSkill()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Sandbox Group Overview](../README.md) — overview of the sandbox seam, policy, and platform runners.
- [`@game-agent/sandbox-local`](../sandbox-local/README.md) — consumes `AclWriteGrant`, `workspaceWriteSid`, `./runner`, and `registerAclDiagnosisSkill`.
- [`@game-agent/win32-process`](../../subprocess/win32-process/README.md) — shared Win32 process and Job Object bindings extended here.
- [`@game-agent/skill`](../../skill/skill/README.md) — skill provider interface used by `registerAclDiagnosisSkill`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/sandbox-local`: when `registerAclDiagnosisSkill(ctx)` is called with `ctx.skills` available, it exposes the `diagnose-windows-sandbox-acl` bundled skill (`assets/diagnose-windows-sandbox-acl/SKILL.md`) for diagnosing unexpected Windows ACL access denials.

#### KV Cache effect

None directly from this library; registering the skill via `@game-agent/sandbox-local` adds a single static bundled skill summary only when `ctx.skills` is mounted on Windows.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries documented in [`src/index.ts`](src/index.ts) and [`src/runner.ts`](src/runner.ts):

- `WRITE_RESTRICTED` tokens restrict file writes only; file reads, network connections, and process visibility stay unconfined, and NTFS hard links can alias a granted workspace file to an outside path.
- Confined children must share the host console; spawning with `CREATE_NO_WINDOW` or `CREATE_NEW_CONSOLE` fails with `STATUS_DLL_INIT_FAILED`, and directories carrying foreign AppContainer package ACEs (`S-1-15-2-*`) are unreadable at Low integrity.
- Writable and private-temp directories must be caller-owned (`WRITE_DAC`/`WRITE_OWNER`), and `tempDir` must be strictly disjoint from writable directories (`assertPrivateTempDisjoint`, `assertTempRootOutsideWorkspace`).
- Workspace-root ACEs remain standing on disk as a reuse cache (`dispose()` revokes only temp grants unless `manageDacls: false` delegates revocation to the caller).

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
