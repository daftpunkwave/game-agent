---
description: "Host stub of the Session Inspector plugin: an empty apply() that lets a client discover the plugin; the browser inspector is not in this repository yet."
kind: "package-reference"
---

# @game-agent/experimental-session-inspector

English | [中文](README.zh.md)

## Summary

`@game-agent/experimental-session-inspector` is the Host half of the Session Inspector plugin, whose package metadata describes a browser inspector for a session's raw log and grouped chat messages. On the Host it does nothing: `apply()` is empty and registers no service, tool, or listener. Its only purpose is to let a client discover the plugin. The browser inspector is not in this repository yet, so mounting this package currently has no visible effect.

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

Mount the row in a profile patch; it injects no services and takes no configuration.

### When to choose it

Mount it only for a client that ships the Session Inspector browser half and looks for this Host package. No such client is in this repository yet; without one, the row is inert.

### Minimal configuration

```yaml
- id: session-inspector
  name: '@game-agent/experimental-session-inspector'
```

[`src/index.ts`](src/index.ts) exports only `apply()`; there is no `Config`, `name`, or `inject`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

The empty `apply()` means loading the package creates a plugin with no effects. [`package.json`](package.json) exports the entry, `./locale/*.json`, `./src/*`, and `./package.json`; it declares no `gameAgent` field and no `./client` export. The `locale/*.json` files carry the plugin's `meta.title` and `meta.description` in eight languages.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Empty `apply()` Host entry |
| [`package.json`](package.json) | Package exports; `@game-agent/kernel` as the only dev dependency |
| [`locale/en.json`](locale/en.json) | English plugin title and description; the other languages sit beside it |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/experimental/`](../README.md) — group overview of experimental packages.
- [`@game-agent/session`](../../core/session/README.md) — session logs and events, the subject the inspector is described as showing.

-----

<a id="model-experience"></a>
## Model Experience

None, as `apply()` registers nothing on the Host.

#### KV Cache effect

None; the package adds no tool, prompt section, or session event.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current state of this package:

- The browser inspector (`src/client/**`, the `./client` export, and its `*.client.*` tests) is not in this repository yet; until it is, the package has no user-visible effect.
- The package has no tests.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
