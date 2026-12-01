---
description: "Zero-dependency browser-safe UUID v4 minting via crypto.getRandomValues and chunked base64 byte encoding."
kind: "package-library"
---

# @game-agent/util-crypto

English | [中文](README.zh.md)

## Summary

`@game-agent/util-crypto` provides zero-dependency UUID v4 minting (`randomUUID`) and base64 byte encoding (`bytesToBase64`) that run identically across Node.js, browsers, and plain-HTTP LAN workers. Because `crypto.randomUUID` is restricted to secure contexts in browsers while `crypto.getRandomValues` works everywhere, `randomUUID` builds RFC 9562 v4 UUIDs directly from `globalThis.crypto.getRandomValues`. `bytesToBase64` encodes `Uint8Array` payloads in `32 KiB` chunks before calling `btoa` so large buffers never overflow JavaScript argument limits.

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

Use `@game-agent/util-crypto` (consumed by `@game-agent/commands` and `@game-agent/llm`) wherever browser-safe or shared client/server code needs random v4 UUIDs or binary-to-base64 encoding without Node-only imports. It is a plain utility library with no kernel plugin interface.

### Entry point

Call `randomUUID()` for an RFC 9562 v4 `Uuid` string or `bytesToBase64(data)` for canonical base64 output. See [`src/index.ts`](src/index.ts) for exact signatures.

```ts
import { bytesToBase64, randomUUID, type Uuid } from '@game-agent/util-crypto'

const id: Uuid = randomUUID()
const encoded = bytesToBase64(new Uint8Array([104, 105])) // 'aGk='
```

Both helpers execute synchronously and require `globalThis.crypto.getRandomValues` and `btoa` in the host JavaScript runtime.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains RFC 9562 bit pinning and chunked base64 encoding; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`randomUUID` fills a 16-byte `Uint8Array` via `globalThis.crypto.getRandomValues`, sets RFC 9562 §5.4 version `4` bits (`(byte & 0x0f) | 0x40`) on byte `6` and variant `10` bits (`(byte & 0x3f) | 0x80`) on byte `8`, and formats lowercase hyphenated hex groups. `bytesToBase64` slices the input `Uint8Array` in `0x8000`-byte (`32768`) strides when calling `String.fromCharCode(...chunk)` before passing the binary string to `btoa`, avoiding call-stack argument overflow on large payloads.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `Uuid`, `randomUUID`, and `bytesToBase64` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/ports`](../ports/README.md) — injected `IdSource` port (`systemIds`, `SequentialIds`) used when core algorithms require deterministic test IDs.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/util-crypto` performs UUID minting and base64 encoding with no model-facing prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/util-crypto` generates no prompt content or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the minimal Web Crypto surface:

- **Requires `globalThis.crypto.getRandomValues` and `btoa`**: Runtimes without Web Crypto `getRandomValues` or global `btoa` cannot execute these helpers.
- **Not deterministic or injectable**: `randomUUID` always draws from `globalThis.crypto.getRandomValues`; deterministic simulations and tests must inject `IdSource` from `@game-agent/ports` instead.
- **UUID v4 and standard base64 only**: Other UUID versions (such as v7) and base64url encoding are not provided.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
