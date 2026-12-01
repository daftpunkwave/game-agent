---
description: "Endpoint-named mock of Typert Remote traffic for client tests: unary answers and stream scripts per <namespace>/<method>, live stream control, a call log, and a Connection carrier face."
kind: "package-library"
---

# @game-agent/remote-mock

English | [中文](README.zh.md)

## Summary

`@game-agent/remote-mock` stands in for a running host in client tests. `RemoteMock.create()` returns a mock whose `$events` stream sends one ready frame; tests register unary answers with `unary`, stream scripts with `stream`, or a whole table with `load`, then drive open streams through `streams` and inspect `log`. Its `rpc` face is the decoded carrier that `installConnection` accepts, so a whole client assembly talks to the mock instead of HTTP. The package imports no DOM, React, or Node modules.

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

Use it in Vitest client tests that call Remote methods through `ctx.remote` or `ctx.connection.rpc`, as the client tests of [`@game-agent/api-remote-gateway`](../../api/remote-gateway/README.md) do. Use [`@game-agent/llm-mock-server`](../llm-mock-server/README.md) instead for model HTTP traffic.

### Entry point

Build the mock, install its carrier, exercise the client, then drive streams and check for unmatched requests; see [`src/index.ts`](src/index.ts) for the exported surface.

```ts
import { installConnection } from '@game-agent/client-connection/client'
import { RemoteMock, ok, openStream } from '@game-agent/remote-mock'

const mock = RemoteMock.create()
  .unary('session/list', ok({ items: [] }))
  .stream('session/control', openStream([{ type: 'baseline' }]))
installConnection(ctx, { transport: { rpc: mock.rpc } })

mock.streams.push('session/control', { type: 'update' })
mock.assertNoUnmatched()
```

A request to an endpoint without a rule fails with `remote-mock: no rule for <endpoint>` and is logged as unmatched; `assertNoUnmatched()` throws with the unmatched endpoints and the registered ones. `mock.remote.<namespace>.<method>` is a Vitest mock per endpoint for one-off overrides and call inspection.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

Each endpoint is either unary or a stream: `modeOf` reports a stream once `stream` declared it, and an unregistered endpoint is dispatched as unary. Registered defaults sit beneath per-endpoint native mocks from `@vitest/spy`, and `mockReset()` restores the implementation that reads the current defaults. Unary handlers receive the positional arguments without the trailing `AbortSignal`, and their value is returned verbatim. `rpc.call` accepts `{ args }` as an array (generated proxies) or one object (the gateway's own endpoints) and rejects when its signal aborts. A stream script receives the open arguments and a `StreamHandle` (`push`, `end`, `fail`, `signal`, `uplink`); `streams.opened` and `streams.drained` let a test wait for opens and consumption.

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public exports |
| [`src/remote-mock.ts`](src/remote-mock.ts) | `RemoteMock`, `ok`, `RemoteTable`, `OpenStreams`, and the `rpc` carrier face |
| [`src/streams.ts`](src/streams.ts) | `StreamScript` builders (`frames`, `openStream`), the queued `MockStream`, `MockClientStream`, `streamHandle`, and `streamMethod` |
| [`src/log.ts`](src/log.ts) | `MockLog`: unary calls, stream opens, requests, and unmatched requests |
| [`src/remote-proxy.ts`](src/remote-proxy.ts) | Lazy namespace proxy behind `mock.remote` and the `MockedRemote` type |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`test-support/`](../README.md) — group overview of test rigs, mocks, and replay helpers.
- [`@game-agent/client-connection`](../../client/connection/README.md) — the client carrier whose `rpc` hook the mock fills.
- [`@game-agent/api-remote-gateway`](../../api/remote-gateway/README.md) — the Remote client whose tests run against the mock.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/remote-mock` answers client Remote calls in tests and never runs inference or formats model prompts.

#### KV Cache effect

The mock never talks to an inference server, so it has no KV Cache impact.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Values are returned verbatim: the mock does not validate arguments or results against generated Typert schemas, and `rpc.call` takes the registered value as the result envelope unchecked, so wrap success values with `ok`.
- `@vitest/spy` is a runtime dependency, so the package belongs in tests, not in production assemblies.
- `streams.drained()` treats an item as drained once the consumer pulls it from the queue, even if the consumer is still processing it, and a stream nobody reads never drains.

### Dev Note

<a id="dev-note"></a>

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
