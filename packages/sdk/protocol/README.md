---
description: "Shared wire protocol library (@game-agent/sdk-protocol): newline-delimited JSON-RPC 2.0 transport over Node streams plus request, result, and notification type maps."
kind: "package-library"
---

# @game-agent/sdk-protocol

English | [中文](README.zh.md)

## Summary

`@game-agent/sdk-protocol` provides `JsonRpcLineTransport` and the named TypeScript wire maps shared by `@game-agent/sdk-jsonrpc-server` and out-of-process SDK clients. Frames carrying `id` and `method` dispatch as requests, `id` alone settles pending responses, and `method` alone delivers notifications over caller-owned `Readable` and `Writable` streams. Use this library when implementing or testing an SDK transport client or server without loading Kernel runtime plugins. Once closed or ended, a transport permanently rejects subsequent `request()` calls.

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

Import `@game-agent/sdk-protocol` in [`@game-agent/sdk-jsonrpc-server`](../server/README.md), TypeScript SDK clients, or wire-level tests that need `JsonRpcLineTransport` (`JsonRpcTransportPeer`) or exact `RigSdkRequestMap`, `RigSdkNotificationMap`, `RigSdkHostRequestMap`, and `RigSdkClientRequestMap` types.

### Entry point

Construct `JsonRpcLineTransport` over a pair of Node streams, install handlers, call `start()`, and exchange typed requests or notifications:

```ts
import { JsonRpcLineTransport } from '@game-agent/sdk-protocol'

const transport = new JsonRpcLineTransport(inputStream, outputStream)
transport.onRequest(async (method, params) => {
  if (method === 'initialize') return { serverInfo: { name: 'game-agent-sdk-runtime', version: '0.0.1' } }
  throw new Error(`Unhandled method: ${method}`)
})
transport.start()
```

Success resolves outbound `request()` promises with `frame.result`, while error responses reject with `JsonRpcResponseError` (`code`, `message`, optional `data`) and stream closures reject with plain `Error`. See [`src/index.ts`](src/index.ts) for re-exports, [`src/transport.ts`](src/transport.ts) for framing behavior, and [`src/types.ts`](src/types.ts) for wire contracts.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

`JsonRpcLineTransport` decodes UTF-8 chunks with `StringDecoder`, splits on `\n`, trims blank lines, and ignores lines that fail `JSON.parse` or are non-object values. Outbound requests allocate `req_<uuid>` identifiers, support `AbortSignal` listener detachment on settlement or cancellation, normalize array/scalar incoming `params` to `{}`, return `-32601` when `requestHandler` is absent, and wrap handler rejections as `-32603`. `flush()` writes an empty barrier string to wait for prior write callbacks without emitting bytes, and `close()` detaches stream listeners while failing every pending waiter.

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public re-export surface for transport classes and wire types |
| [`src/transport.ts`](src/transport.ts) | `JsonRpcLineTransport`, `JsonRpcResponseError`, and `JsonRpcTransportPeer` over `Readable`/`Writable` |
| [`src/types.ts`](src/types.ts) | Wire request, response, approval, question, working-directory, and notification type maps |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/sdk-jsonrpc-server`](../server/README.md) — server plugin implementing every method in `RigSdkRequestMap`.
- [`@game-agent/session`](../../core/session/README.md) — `SessionEvent` and `SessionId` types streamed in `session.event`.
- [`@game-agent/user-questions`](../../interaction/user-questions/README.md) — question item and answer schemas mirrored by `SdkUserQuestion*`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/sdk-protocol` provides only stream JSON-RPC framing and TypeScript wire types outside model prompts and tools.

#### KV Cache effect

None; transport serialization and protocol definitions do not touch model context or message history.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Verified constraints of `@game-agent/sdk-protocol`:

- Malformed lines and unhandled notifications are ignored silently: invalid JSON frames drop without error frames, unrouted requests return `-32601`, and throwing request handlers collapse to `-32603` messages.
- Permanent closure failure latch: after `close()`, input `'end'`, or input `'error'`, `JsonRpcLineTransport` caches that first error and rejects all future `request()` calls even if `start()` is invoked again.
- Single handler slots: `onRequest()` and `onNotification()` replace any previously registered handler rather than multiplexing listeners.
- Caller-owned stream lifetimes: `close()` removes listeners and fails pending calls without closing or destroying `input` or `output`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
