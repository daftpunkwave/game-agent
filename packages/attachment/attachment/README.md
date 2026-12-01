---
description: Abstract AttachmentStore service seam, image admission validators, and request-projection helpers.
kind: package-reference
---

# @game-agent/attachment

English | [中文](README.zh.md)

## Summary

`@game-agent/attachment` defines the abstract `AttachmentStore` kernel service registered at `ctx.attachments`, decoupling attachment producers and consumers from storage backends. It exports strict admission helpers (`admitEncodedImages`, `admitEncodedFile`, `admitPromptContent`), image resize math (`requestImageDimensions`, `longEdgeDimensions`), branded `AttachmentId` and `ImageVariantId` types, and typed `AttachmentError` codes. Consumers depend only on this seam while runtime profiles mount a concrete provider.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>

## Use this package

### Install and mount

Add `@game-agent/attachment` as a dependency to inject or consume `ctx.attachments`, and mount a concrete implementation such as [`@game-agent/attachment-local`](../attachment-local/README.md) in the active runtime profile. Because `AttachmentStore` is an abstract base class, providers extend it and register themselves on the `'attachments'` service key rather than mounting this package directly.

```ts
import { AttachmentStore, AttachmentError } from '@game-agent/attachment'
import type { ImageMediaType, PromptAttachmentRef } from '@game-agent/attachment/types'
```

### Configuration

`@game-agent/attachment` defines no standalone plugin `Config` schema; runtime limits such as byte caps, pixel limits, and image counts are returned by the active provider via `imageLimits()`.

### Public API

`ctx.attachments` exposes `AttachmentStore` (`Service` key `'attachments'`) alongside standalone admission and geometry utilities:

| Symbol | Role | Source |
|---|---|---|
| `AttachmentStore` | Abstract base service implementing `imageLimits()`, `validateImage()`, `saveImages()`, `admitPromptContent()`, and abstract `saveImage()` / `readImage()` | [index.ts](src/index.ts) |
| `AttachmentError`, `isAttachmentError`, `isImageAdmissionError` | Typed error class and guards covering admission, lookup, I/O, projection, and unsupported-file codes | [error.ts](src/error.ts) |
| `admitEncodedImages`, `admitEncodedFile`, `decodeBase64Strict` | Pure admission validators decoding base64 payloads, sniffing headers, and checking dimension/pixel/byte budgets | [admission.ts](src/admission.ts) |
| `requestImageDimensions`, `longEdgeDimensions` | Pure aspect-ratio-preserving pixel and long-edge scaling math for LLM request projection | [request-projection.ts](src/request-projection.ts) |
| `@game-agent/attachment/types` | `ImageMediaType` (`image/png`, `image/jpeg`, `image/webp`, `image/gif`), `AttachmentId`, `ImageVariantId`, and storage DTOs | [types.ts](src/types.ts) |

-----

<a id="understand-the-implementation"></a>

## Understand the implementation

<details>
<summary>Architecture and source map</summary>

### Design concept

The package acts purely as a kernel service seam so session commands, HTTP upload bridges, and LLM request builders never hardcode local disk paths or raster libraries. `AttachmentStore` validates batches strictly up front via `admitEncodedImages` before dispatching any write call, guaranteeing that validation failures perform zero writes. Optional capabilities such as verbatim file streaming (`saveFile`, `saveFileStream`, `readFileStream`) and downscaled LLM request projection (`readImageRequest`) have fail-closed default implementations that reject with `ATTACHMENT_FILES_UNSUPPORTED` or `ATTACHMENT_PROJECTION_UNSUPPORTED` unless a provider overrides them.

### Source map

| File | Responsibility |
|---|---|
| [index.ts](src/index.ts) | Declares `AttachmentStore`, augments `Context` (`ctx.attachments`), and re-exports package helpers |
| [types.ts](src/types.ts) | Defines branded IDs, supported `ImageMediaType` literals, limits, storage metadata, and file-store records |
| [error.ts](src/error.ts) | Defines `AttachmentErrorCode`, `AttachmentError`, and error category predicates |
| [admission.ts](src/admission.ts) | Implements base64 strict decoding, container sniffing, pixel/dimension checks, and batch limit admission |
| [request-projection.ts](src/request-projection.ts) | Computes target dimensions under `maxPixels` and `maxLongEdge` constraints without upscaling |

</details>

-----

<a id="further-exploration"></a>

## Further exploration

- [`@game-agent/attachment-local`](../attachment-local/README.md): Local filesystem provider implementing `AttachmentStore`.
- [`@game-agent/llm`](../../llm/llm/README.md): Request builder consuming `readImageRequest` and attachment references.
- [Session Subsystem](../../../docs/subsystems/session.md): How session turns admit and reference attachments.

-----

<a id="model-experience"></a>

## Model Experience

Indirectly, through `@game-agent/llm` and command/tool consumers that resolve image attachments into model-bound prompt content or fail-fast admission errors; this package registers no prompt sections or tools directly.

#### KV Cache effect

This package introduces no system prompts, tool schemas, or per-turn markers, so it exerts zero KV cache invalidation pressure on its own.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

As an abstract service seam, `@game-agent/attachment` intentionally delegates persistence, concurrency control, and lifecycle retention to concrete providers.

- Does not store or read attachments directly; a concrete provider such as `@game-agent/attachment-local` must be mounted for `ctx.attachments` to exist at runtime.
- `saveImages()` and `admitPromptContent()` validate all inputs before starting writes, but if an underlying storage write fails after an earlier object is published, orphaned objects are not automatically rolled back or garbage-collected.
- Default `saveFile()`, `saveFileStream()`, `readFileStream()`, and `readImageRequest()` methods throw `ATTACHMENT_FILES_UNSUPPORTED` or `ATTACHMENT_PROJECTION_UNSUPPORTED` unless overridden by the provider, and `imageHostPath()` / `fileHostPath()` return `undefined` by default.

<a id="dev-note"></a>

### Dev Note

<details>
<summary>Developer notes</summary>

None.

</details>
