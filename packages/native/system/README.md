---
description: "Locate and probe the Linux Landlock launcher and invoke non-blocking POSIX flock(2) via Koffi."
kind: "package-library"
---

# @game-agent/native-system

English | [中文](README.zh.md)

## Summary

`@game-agent/native-system` exposes two targeted OS-level subpaths: `./flock` for non-blocking exclusive POSIX `flock(2)` file locks via `koffi`, and `./landlock-run` for locating the packaged Linux Landlock launcher, building filesystem grant flags (`grantArgs`), and probing kernel Landlock support cleanly without leaking native toolchain quirks into callers.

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

Use `@game-agent/native-system` inside local sandbox or atomic-lock infrastructure (`@game-agent/sandbox-local`, `@game-agent/atomic-write`) instead of invoking raw FFI symbols inline. It has no root `.` entrypoint or kernel plugin surface; callers import `./landlock-run` or `./flock` explicitly.

### Entry point

Import from the declared subpaths [`src/landlock-run.ts`](src/landlock-run.ts) or [`src/flock.ts`](src/flock.ts):

```ts
import { launcherPath, grantArgs, probe } from '@game-agent/native-system/landlock-run'
import { tryLockExclusive } from '@game-agent/native-system/flock'

const enforcement = await probe()
await tryLockExclusive(fd)
```

`probe()` returns structured `LandlockEnforcement` facts (and `launcherPath` / `grantArgs` resolve the packaged `LAUNCHER_BIN`), while `tryLockExclusive(fd)` resolves when the exclusive lock is acquired and rejects on contention (`EWOULDBLOCK`) or unsupported platforms.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`src/flock.ts` loads `flock(int fd, int operation)` via `koffi` on POSIX hosts so open file descriptors can take non-blocking locks without shelling out. `src/landlock-run.ts` resolves the helper binary relative to its module location, constructs `--ro` / `--rw` / executable grant arguments in `grantArgs`, and invokes `--probe` to report exact Landlock ABI enforcement while reserving exit code `LAUNCHER_FAILURE_EXIT`.

### Source map

| File | Role |
|---|---|
| [`src/flock.ts`](src/flock.ts) | Non-blocking exclusive POSIX `flock(2)` wrapper via `koffi` |
| [`src/landlock-run.ts`](src/landlock-run.ts) | `LAUNCHER_BIN`, `LAUNCHER_FAILURE_EXIT`, `launcherPath`, `grantArgs`, and `probe` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`native/`](../README.md) — group overview.
- [`@game-agent/sandbox-local`](../../sandbox/sandbox-local/README.md) — consumes `landlock-run` in its Linux sandbox chain.
- [`@game-agent/atomic-write`](../../util/atomic-write/README.md) — sibling atomic file and lock utility.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/native-system` operates purely on host OS descriptors and native sandbox helper binaries without touching prompts or tools.

#### KV Cache effect

This library never contributes prompts or tool definitions, so it has no impact on KV Cache reuse.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Both subpaths target POSIX/Linux primitives directly and depend on host support:

- `landlock-run` targets Linux kernels supporting Landlock and requires the packaged helper executable to be installed; non-Linux hosts cannot use Landlock confinement.
- `flock` binds POSIX libc `flock(2)` through `koffi` and is unavailable on Windows or in browser environments.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
