---
description: "Streaming browser binary and image upload service (ctx.fileUploads) issuing staged receipts bound to agent prompts."
kind: "package-reference"
---

# @game-agent/client-file-upload

English | [中文](README.zh.md)

## Summary

`@game-agent/client-file-upload` exposes `ctx.fileUploads` (`FileUploads`) and registers the authenticated `/api/session/uploadFileBinary` route over `ctx.connection`. Clients stream uploaded files or images directly into `ctx.attachments`, receive staged `FileUploadReceiptId` tokens before sending a prompt, and let prompt/command pipelines bind or retire those receipts deterministically.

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

Mount `@game-agent/client-file-upload` when a web or remote client uploads large files or images independently of chat RPC frames so attachments enter `ctx.attachments` via streaming I/O and bind cleanly at message submission time.

### Minimal configuration

`@game-agent/client-file-upload` exports `FileUploads` as default (`inject = ['agents', 'attachments', 'commands', 'connection']`) and requires no `Config` fields (`config: {}`):

```ts
import FileUploads from '@game-agent/client-file-upload'

ctx.plugin(FileUploads)
```

See [`src/index.ts`](src/index.ts) for `uploadStream`, `uploadImageStream`, `bindPrompt`, and `retirePrompt`, and [`src/types.ts`](src/types.ts) for client-safe receipt types.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`handleFileUploadHttp` (`http-route.ts`) authorizes raw binary uploads against the target agent/session on `FILE_UPLOAD_PATH` and streams bytes into `FileUploads`, which stores payloads in `ctx.attachments` and emits short-lived `StagedAttachment` handles tracked by branded `FileUploadReceiptId`. `bindPrompt` attaches committed receipts onto prompt turns and `retirePrompt` releases unclaimed receipts cleanly.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `FileUploads` (`ctx.fileUploads`), upload methods, and prompt binding/retirement |
| [`src/http-route.ts`](src/http-route.ts) | `handleFileUploadHttp` authenticated streaming intake handler |
| [`src/protocol.ts`](src/protocol.ts) | `FILE_UPLOAD_PATH` and relative `FILE_UPLOAD_ROUTE` constants |
| [`src/types.ts`](src/types.ts) | Browser-safe `FileUploadReceiptId`, `StagedAttachment`, and `ClientFileUploadHooks` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`client/`](../README.md) — group overview.
- [`@game-agent/attachment`](../../attachment/attachment/README.md) — underlying `ctx.attachments` storage seam.
- [`@game-agent/client-connection`](../connection/README.md) — HTTP/RPC transport and authentication hosting `/api/session/uploadFileBinary`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through bound `PromptFileBinding` attachments resolved into user turns when prompts submit; this package adds no system prompt sections or tools of its own.

#### KV Cache effect

Staged upload receipts resolve to stable content-addressed attachment entries before turn assembly, avoiding cache churn on already-submitted history.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Upload intake relies on composed attachment and session resolution services:

- Requires an active `ctx.attachments` backend capable of stream or image storage as well as `ctx.agents`, `ctx.commands`, and `ctx.connection`.
- Staged receipts exist only in host memory for the live session lifecycle until bound or retired.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
