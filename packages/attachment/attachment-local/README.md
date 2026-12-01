---
description: Content-addressed local disk AttachmentStore with lazy sharp image normalization and request caching.
kind: package-reference
---

# @game-agent/attachment-local

English | [中文](README.zh.md)

## Summary

`@game-agent/attachment-local` implements [`@game-agent/attachment`](../attachment/README.md) (`ctx.attachments`) on the local filesystem. It validates inbound images, atomically persists content-addressed PNG/JPEG/WebP objects under `<gameAgentHome>/attachments/v1`, normalizes oversized raster inputs lazily through `sharp`, and deduplicates cached LLM request variants under the attachment cache directory. It also supports verbatim host-side file storage and streaming for uploaded files.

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

Mount `LocalAttachmentStore` in a runtime profile patch (as configured in the base bundle [game-agent.patch.yml](../../bundle/base/game-agent.patch.yml)):

```yaml
- id: attachment-local
  name: '@game-agent/attachment-local'
  config: {}
```

### Configuration

`LocalAttachmentStore.Config` controls storage root, admission ceilings, normalization thresholds, compression concurrency, and request-projection headroom:

| Option | Type | Default | Purpose |
|---|---|---|---|
| `gameAgentHome` | `string` | `$GAME_AGENT_HOME` or `~/.game-agent` | Base directory for persistent `attachments/v1` objects and request-image caches |
| `maxImageBytes` | `number` | `52428800` (50 MiB) | Maximum encoded byte size accepted per inbound image |
| `maxImagesPerMessage` | `number` | `20` | Maximum images admitted in a single prompt batch |
| `maxMessageImageBytes` | `number` | `209715200` (200 MiB) | Total decoded byte budget across all images in one batch |
| `maxImagePixels` | `number` | `64000000` | Maximum inbound pixel count (`width * height`) |
| `maxImageDimension` | `number` | `65535` | Maximum inbound width or height in pixels |
| `normalizedImageMaxPixels` | `number` | `4194304` (`2048 * 2048`) | Pixel target above which `sharp` downscales stored images |
| `normalizedImageMaxDimension` | `number` | `8192` | Edge target above which `sharp` downscales stored images |
| `normalizedImageMaxBytes` | `number` | `4194304` (4 MiB) | Byte target triggering lossy WebP/JPEG recompression |
| `imageCompressionConcurrency` | `number` | `2` (`1..8`) | FIFO semaphore cap on concurrent `sharp` compression tasks |
| `requestImageMinShrinkFactor` | `number` | `1.1` (`> 1`) | Minimum shrink factor before caching a downscaled request-image variant |
| `requestImageByteHeadroom` | `number` | `0.95` (`0 < x <= 1`) | Target fraction of `maxBytes` when encoding request-image variants |

### Public API

`LocalAttachmentStore` implements the full [`AttachmentStore`](../attachment/README.md) service interface on `ctx.attachments`, adding disk persistence, host path resolution (`imageHostPath`, `fileHostPath`), verbatim file streaming (`saveFile`, `saveFileStream`, `readFileStream`), and bounded cached projection (`readImageRequest`).

-----

<a id="understand-the-implementation"></a>

## Understand the implementation

<details>
<summary>Architecture and source map</summary>

### Design concept

Inbound images pass strict magic-byte container validation before hitting disk, and already-compact valid images are stored as SHA-256 content-addressed objects without decoding through `sharp`. Oversized images enter a bounded `CompressionLimiter` queue, orient via EXIF, normalize to 8-bit sRGB, and step through the quality ladder `[85, 75, 60]` (WebP when alpha is present, JPEG when opaque). Directory layouts use `0700` permissions and `0400` read-only published files, while `readImageRequest` deduplicates identical `request-image-v7` transforms in memory via `SharedRequest` and on disk inside the cache directory.

### Source map

| File | Responsibility |
|---|---|
| [index.ts](src/index.ts) | Defines `LocalAttachmentStore`, validates `Config`, and implements the `AttachmentStore` methods |
| [normalization.ts](src/normalization.ts) | Decides fast-path storage vs. `sharp` downscaling and recompression against configured thresholds |
| [store.ts](src/store.ts) | Manages `attachments/v1/{objects,tmp}` layout, SHA-256 object naming, atomic promotion, and path reads |
| [file-store.ts](src/file-store.ts) | Handles content-addressed verbatim file storage, streaming writes, and sanitized Windows-safe filenames |
| [request-image.ts](src/request-image.ts) | Implements cached request-image variant resolution (`request-image-v7`) and `SharedRequest` deduplication |
| [image.ts](src/image.ts) | Lazily loads native `sharp` via `@game-agent/lazy-require` and extracts normalized metadata |
| [encoding.ts](src/encoding.ts) | Encodes pixel-capped WebP/JPEG variants across `[85, 75, 60]` quality tiers to meet byte budgets |
| [compression-limiter.ts](src/compression-limiter.ts) | Provides FIFO async concurrency gating bounded by `imageCompressionConcurrency` |

</details>

-----

<a id="further-exploration"></a>

## Further exploration

- [`@game-agent/attachment`](../attachment/README.md): Abstract `AttachmentStore` seam and shared admission validators.
- [`@game-agent/file-upload`](../../client/file-upload/README.md): HTTP multipart staging bridge writing uploaded files into the store.
- [`@game-agent/bundle-base`](../../bundle/base/README.md): Default runtime profile wiring `attachment-local`.

-----

<a id="model-experience"></a>

## Model Experience

Indirectly, by normalizing stored images to bounded pixel/byte ceilings and serving size-budgeted `readImageRequest` variants so multimodal prompts stay within provider limits without redundant re-encoding across turns.

#### KV Cache effect

Content-addressed `AttachmentId` values and deterministic `request-image-v7` variants preserve stable image bytes across repeated turns in a session, avoiding spurious visual token churn when historical user attachments stay within context.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

`@game-agent/attachment-local` prioritizes corruption resistance and zero-config local persistence over automated lifecycle pruning.

- Requires the native `sharp` binary addon to load cleanly on first normalization or `readImageRequest` transform; pure fast-path admission of compliant images still succeeds without touching `sharp` unless normalization is triggered.
- Content-addressed objects, verbatim files, and cached request-image variants have no built-in garbage collection or disk retention cap, so stale blobs remain on disk until cleaned externally.
- Animated GIFs that exceed normalization thresholds are flattened to a single-frame 8-bit sRGB image on normalization.
- Verbatim file methods (`saveFile`, `saveFileStream`) do not enforce per-file byte limits in this store (callers or upload endpoints own size bounds).

<a id="dev-note"></a>

### Dev Note

<details>
<summary>Developer notes</summary>

None.

</details>
