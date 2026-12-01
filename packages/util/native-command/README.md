---
description: "Shell-free host-native command runner, cross-platform path/text openers, OS file association queries, XDG desktop-entry helpers, and WSL handoff."
kind: "package-library"
---

# @game-agent/native-command

English | [中文](README.zh.md)

## Summary

`@game-agent/native-command` provides shell-free host-native OS integrations for **game-agent** API controllers. `runNativeCommand` wraps `execFile` with UTF-8 stdio, `AbortSignal` cancellation, and explicit Windows startup visibility (`hidden` or `visible`). Cross-platform helpers check desktop availability (`canOpenNativePath`), open paths, associated handlers, or text editors (`openNativePath`, `openNativeAssociatedPath`, `openNativeTextFile`), reveal files in Finder/Explorer/Linux file managers (`revealNativePath`), and query or launch registered file handlers (`nativeFileApplications`, `openNativeFileApplication`), with automatic `wslpath` translation on WSL.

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

Use `@game-agent/native-command` (consumed by `@game-agent/api-session-controller`, `@game-agent/api-settings-controller`, and `@game-agent/api-workspace-controller`) whenever Host UI actions open local paths, reveal files, or query OS-registered applications without spawning a shell. Import `@game-agent/native-command/types` in browser-safe code for `NativeFileApplication` and `parseNativeFileApplications`. It is a plain utility library with no kernel plugin interface.

### Entry point

Pass an authorized local path and caller `AbortSignal` to `openNativePath`, `revealNativePath`, or `nativeFileApplications`, optionally injecting `PathOpenerInternals` in tests. See [`src/index.ts`](src/index.ts) and [`src/types.ts`](src/types.ts) for exact contracts.

```ts
import { canOpenNativePath, nativeFileApplications, openNativePath } from '@game-agent/native-command'

const controller = new AbortController()
if (canOpenNativePath()) {
  const apps = await nativeFileApplications('/abs/path/notes.md', controller.signal)
  await openNativePath('/abs/path/notes.md', controller.signal)
}
```

Commands reject on non-zero exit codes or abort signals (except Windows `explorer.exe` exit code `1`, which indicates delegated handoff unless aborted). `openNativeFileApplication` re-queries registered handlers and throws if the application ID is not registered for that file.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains platform dispatch, Explorer encoding, and handler validation; public contracts are covered in [Use this package](#use-this-package).

### Design concept

Every OS call passes through `runNativeCommand` (`execFile` without a shell). On Linux, `isWsl` detects `WSL_DISTRO_NAME`, `WSL_INTEROP`, or `os.release()` containing `microsoft` and translates paths with `wslpath -w` for the Windows desktop. `path-opener.ts` opens browser-renderable documents (`.html`, `.htm`, `.xhtml`, `.svg`) in the default browser on macOS (`defaults read` LaunchServices `https` bundle) and Linux (`$BROWSER`) before falling back to `open` / `xdg-open`, while Windows passes `explorerTarget`-encoded `file://` URIs (decoding UTF-8 non-ASCII escapes while escaping `,` and `=`) to `explorer.exe`. File-association queries invoke `gio mime` plus XDG desktop/icon files on Linux, JXA `AppKit` with bundle/name deduplication on macOS, and COM `SHAssocEnumHandlers` / `IHandler` via C# in PowerShell (`-EncodedCommand`, never interpolating paths into scripts) on Windows.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel exporting runner, WSL detection, openers, file associations, and XDG helpers |
| [`src/runner.ts`](src/runner.ts) | `runNativeCommand` (`execFile` boundary), `NativeCommandRunner`, and linear-time `trimLineEnds` |
| [`src/host-environment.ts`](src/host-environment.ts) | `isWsl` and `HostEnvironmentFacts` |
| [`src/path-opener.ts`](src/path-opener.ts) | `canOpenNativePath`, `nativeFileManager`, `revealNativePath`, and `openNative*` openers |
| [`src/file-applications.ts`](src/file-applications.ts) | `nativeFileApplications` and `openNativeFileApplication` with macOS JXA query and launch revalidation |
| [`src/file-applications-linux.ts`](src/file-applications-linux.ts) | `parseGioMime` and `linuxFileApplications` |
| [`src/file-applications-windows.ts`](src/file-applications-windows.ts) | `windowsFileApplications` using COM `SHAssocEnumHandlers` and `IHandler` |
| [`src/desktop-entry.ts`](src/desktop-entry.ts) | `desktopEntryFields`, `desktopDataDirectories`, and `desktopApplicationIcon` for XDG `.desktop`/icons |
| [`src/types.ts`](src/types.ts) | Browser-safe `NativeFileApplication` interface and `parseNativeFileApplications` validator (`./types`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/api-workspace-controller`](../../api/workspace-controller/README.md) — API controller exposing native path opening and file application discovery.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/native-command` executes host desktop open and association actions for UI controllers with no model-facing prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/native-command` emits no prompt content or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect desktop OS interfaces and caller-owned authorization:

- **Caller owns path authorization**: Openers and association helpers assume the caller already verified local access to the passed path.
- **Linux desktop requirement**: `canOpenNativePath()` returns `false` on headless Linux without WSL, `$DISPLAY`, or `$WAYLAND_DISPLAY`, and Linux association queries require `gio` plus XDG `.desktop` files.
- **No selection guarantee on Explorer reveal**: `revealNativePath` accepts `explorer.exe` exit code `1` as delegated handoff, which does not confirm the item was visually highlighted if the path does not exist.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
