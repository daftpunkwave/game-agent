---
description: "Packaged @vscode/ripgrep binary resolution, --no-config subprocess spawning, and streaming UTF-8 line consumption with early termination."
kind: "package-library"
---

# @game-agent/util-ripgrep

English | [中文](README.zh.md)

## Summary

`@game-agent/util-ripgrep` resolves the packaged `ripgrep` executable (`resolveRgPath`), launches it via a composed `SubprocessRuntime` with `--no-config` prepended (`spawnRipgrep`), and streams UTF-8 output line-by-line with early termination (`readRipgrepLines`). It checks single-file `-rg` sidecars first and maps Electron `.asar` paths to `.asar.unpacked`, never falling back to ambient system binaries. Returning `false` from `onLine` terminates the subprocess and awaits stream and process quiescence before resolving.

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

Use `@game-agent/util-ripgrep` (consumed by `@game-agent/api-workspace-files` and `@game-agent/tool-fs-search`) whenever running bounded text or file searches with the packaged `rg` binary through `@game-agent/subprocess`. It is a plain utility library with no kernel plugin interface.

### Entry point

Spawn `rg` with `spawnRipgrep(subprocess, spec)` and stream stdout records with `readRipgrepLines(handle, separator, onLine)`. See [`src/index.ts`](src/index.ts) for exact contracts.

```ts
import { readRipgrepLines, spawnRipgrep } from '@game-agent/util-ripgrep'

const handle = await spawnRipgrep(subprocess, { cwd: '/workspace', argv: ['--files', '--null'], stdio: 'pipe' })
const { outcome, stopped } = await readRipgrepLines(handle, '\0', (filePath) => {
  matches.push(filePath)
  return matches.length < 100
})
```

`readRipgrepLines` rejects if `handle.stdout` is missing (terminating the subprocess first) or if subprocess completion fails; exit code interpretation and cancellation handling remain owned by the caller.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains binary resolution, config isolation, and stream teardown; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`resolveRgPath` memoizes a single lazy resolution promise per process: if `'pkg' in process` and `<execDir>/<name>-rg.exe` (Windows) or `${process.execPath}-rg` exists, it selects that sidecar; otherwise it dynamically imports `@vscode/ripgrep` and rewrites `.asar` segments to `.asar.unpacked` when running under Electron. `spawnRipgrep` prepends `[executable, '--no-config', ...spec.argv]` so user ripgrep config files cannot inject preprocessors. `readRipgrepLines` decodes piped stdout as UTF-8, splits records on `'\n'` or `'\0'`, terminates the handle immediately when `onLine` returns `false`, and awaits `Promise.allSettled([reading, handle.done])` plus `handle.waitForExit()` in `finally`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `resolveRgPath`, `spawnRipgrep`, `readRipgrepLines`, and `RipgrepLinesResult` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/subprocess`](../../subprocess/subprocess/README.md) — `SubprocessRuntime` peer dependency used to spawn `rg`.
- [`@game-agent/tool-fs-search`](../../fs/tool-fs-search/README.md) — file/grep search tool consuming `spawnRipgrep` and `readRipgrepLines`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/util-ripgrep` resolves and streams ripgrep subprocesses without constructing model prompts, messages, or tool schemas.

#### KV Cache effect

None, as `@game-agent/util-ripgrep` emits no prompt content or tool definitions.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect packaged-binary isolation and UTF-8 streaming assumptions:

- **Requires piped stdout**: `readRipgrepLines` throws `'ripgrep requires piped stdout'` and terminates the handle if `handle.stdout` is `undefined`.
- **UTF-8 line decoding**: Non-UTF-8 bytes in paths or file contents are decoded with U+FFFD replacement characters.
- **No ambient `PATH` fallback**: `resolveRgPath` uses only a packaged `-rg` sidecar or `@vscode/ripgrep` (`--no-config` always enforced) and never searches system `PATH`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
