---
description: "Shared low-level Win32 process, command-line quoting, CRT stdio descriptor, and Job Object primitives consumed by subprocess-local and sandbox-windows-acl."
kind: "package-library"
---

# @game-agent/win32-process

English | [中文](README.zh.md)

## Summary

`@game-agent/win32-process` provides low-level Win32 process spawning, CreateProcess command-line quoting, CRT FD-3 control-pipe inheritance, and Job Object management primitives over lazy `koffi` FFI bindings. `@game-agent/subprocess-local` consumes it for Windows Job Object containment, while `@game-agent/sandbox-windows-acl` extends its binding table (`extendWin32ProcessBindings`) for `CreateProcessAsUserW` restricted-token launches. Every checked Win32 API failure throws `Win32Error` (`WIN32_ERROR`) carrying the failing `api` name and numeric `win32Code`. It is a Windows-only primitive library with no kernel plugin surface.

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

### When to use it

Use `@game-agent/win32-process` inside Win32 process-containment or sandbox packages (`@game-agent/subprocess-local`, `@game-agent/sandbox-windows-acl`) when Node.js `child_process` cannot express Job Object assignment before resume, CRT control-FD inheritance, or extended Win32 bindings. It registers no kernel plugin.

### Entry point

Spawn piped or Job-contained processes with `spawnPipedProcess()`, `spawnInheritedJobProcess()`, or `spawnCurrentTokenJobProcess()`, wait with `waitForProcessExit()`, and close handles with `closeHandleChecked()`; Win32 failures throw `Win32Error`. See [`src/index.ts`](src/index.ts) and [`src/process.ts`](src/process.ts) for all exports.

```ts
import { closeHandleChecked, spawnPipedProcess, waitForProcessExit } from '@game-agent/win32-process'

const child = spawnPipedProcess({ commandLine: 'cmd.exe /c echo ok' })
const { exitCode } = await waitForProcessExit(child.processHandle)
closeHandleChecked(child.processHandle, 'process')
```

On any failing `CreateProcessW`, `CreateJobObjectW`, or handle operation, `throwLastError()` / `throwWin32()` throws `Win32Error` (`code: 'WIN32_ERROR'`) after releasing allocated buffers and handles.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Lazy `koffi` bindings**: [`src/koffi.ts`](src/koffi.ts) and [`src/ffi.ts`](src/ffi.ts) load `koffi` (`kernel32.dll`) only on demand so non-Windows imports pay zero DLL load cost, and expose `extendWin32ProcessBindings()` so sibling libraries like `@game-agent/sandbox-windows-acl` can attach additional Win32 symbols onto one shared binding context.
- **Job-contained suspended launch**: `spawnInheritedJobProcess()` and `spawnCurrentTokenJobProcess()` create a `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` Job Object, spawn the process `CREATE_SUSPENDED` with `CREATE_UNICODE_ENVIRONMENT` and `STARTF_USESTDHANDLES`, assign the process to the Job before `ResumeThread`, and optionally wire an inherited FD-3 control pipe via [`src/control-stdio.ts`](src/control-stdio.ts).
- **Deterministic Windows quoting**: `quoteArg()` and `buildCommandLine()` implement Microsoft C runtime `CommandLineToArgvW` escaping rules verified against `quote.spec.ts`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public library barrel re-exporting process, FFI, and error primitives |
| [`src/process.ts`](src/process.ts) | `quoteArg()`, `buildCommandLine()`, `spawnPipedProcess()`, Job Object spawns, and pipe draining |
| [`src/ffi.ts`](src/ffi.ts) | Lazy `kernel32.dll` `koffi` bindings, `STARTUPINFOW`/`PROCESS_INFORMATION` codecs, and `extendWin32ProcessBindings()` |
| [`src/abi.ts`](src/abi.ts) | Verified x64 Win32 constants, struct sizes, and Job Object flag offsets |
| [`src/control-stdio.ts`](src/control-stdio.ts) | `inheritedControlStdio()` encoding Node/CRT startup descriptor blocks for FD-3 inheritance |
| [`src/errors.ts`](src/errors.ts) | `WIN32_ERROR` code and `Win32Error` class |
| [`src/koffi.ts`](src/koffi.ts) | Lazy CommonJS `koffi` loader via `@game-agent/lazy-require` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Subprocess Group Overview](../README.md) — places `win32-process` alongside `subprocess` and `subprocess-local`.
- [`@game-agent/subprocess-local`](../subprocess-local/README.md) — consumes `win32-process` inside its Windows Job Object runner.
- [`@game-agent/sandbox-windows-acl`](../../sandbox/sandbox-windows-acl/README.md) — extends `win32-process` FFI bindings for `WRITE_RESTRICTED` token spawns.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/subprocess-local` and `@game-agent/sandbox-windows-acl` when executing Windows commands under Job Object or ACL confinement.

#### KV Cache effect

None directly; `@game-agent/win32-process` is a low-level OS library with no system prompts or tool definitions.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/abi.ts`](src/abi.ts) and [`src/ffi.ts`](src/ffi.ts):

- Windows-only (`kernel32.dll` via `koffi`) with `STARTUPINFOW_SIZE`, `PROCESS_INFORMATION_SIZE`, and Job Object struct offsets verified for x64 ABI layouts.
- Requires `koffi` native bindings to be loadable at runtime on Windows; non-Windows hosts can import types and pure helpers (`quoteArg`) but cannot invoke FFI spawns.
- `spawnCurrentTokenJobProcess()` and `probeCurrentTokenJobSupport()` require Windows `CreateProcessW` + nested Job Object support (present since Windows 8 / Server 2012) when already running inside an outer Job.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
