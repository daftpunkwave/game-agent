---
description: "Abstract workspace-directory picking capability seam (ctx.directoryPicker) separating native dialog and remote browse backends."
kind: "package-reference"
---

# @game-agent/host-directory-picker

English | [中文](README.zh.md)

## Summary

`@game-agent/host-directory-picker` defines the abstract `ctx.directoryPicker` kernel service (`DirectoryPicker`), decoupling web-GUI workspace selection from how hosts open directories. Implementations advertise `DirectoryPickerCapabilities` (`native` dialog or remote `browse` listing over `./types` `DirectoryEntry` / `DirectoryListing`) while consumers handle explicit `DirectoryPickerErrorCode` failures cleanly.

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

Depend on `@game-agent/host-directory-picker` in controllers (`@game-agent/api-workspace-controller`) or host backends that pick or browse candidate workspace folders. Consumers must not import a concrete dialog driver directly when `ctx.directoryPicker` provides the seam.

### Minimal configuration

`@game-agent/host-directory-picker` exports the `DirectoryPicker` service class (`ctx.directoryPicker`) and `./types` without taking plugin `Config` fields (`config: {}`):

```ts
import DirectoryPicker from '@game-agent/host-directory-picker'

export default class CustomDirectoryPicker extends DirectoryPicker {
  // Implement native/browse directory selection capabilities
}
```

See [`src/index.ts`](src/index.ts) for capability interfaces and `DirectoryPickerError`, and [`src/types.ts`](src/types.ts) for browser-safe `DirectoryEntry` / `DirectoryListing`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Because native desktop OS pickers (`native`) and headless remote directory browsers (`browse`) expose fundamentally different interaction shapes, `DirectoryPicker` models explicit capability flags (`DirectoryPickerCapabilities`) rather than forcing one lowest-common-denominator call. Keeping `./types` free of runtime kernel imports lets browser clients consume the exact same listing DTOs over Typert remotes.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Abstract `DirectoryPicker` service, `ctx.directoryPicker` augmentation, capability & error types |
| [`src/types.ts`](src/types.ts) | Client-safe `DirectoryEntry` and `DirectoryListing` types (`./types`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`host/`](../README.md) — group overview of host services.
- [`@game-agent/api-workspace-controller`](../../api/workspace-controller/README.md) — consumes `ctx.directoryPicker` to expose remote workspace selection.
- [`@game-agent/workspace`](../../workspace/workspace/README.md) — active workspace resolution service.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/host-directory-picker` handles operator UI directory selection and never supplies model prompts or tools.

#### KV Cache effect

This service operates strictly on host UI workspace selection and has zero KV Cache impact.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

As a capability seam, concrete picker behavior is supplied externally:

- Provides no default implementation; profiles without a concrete provider leave `ctx.directoryPicker` unimplemented or unavailable.
- Callers must inspect `capabilities` to branch between native modal selection and remote directory listing.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
