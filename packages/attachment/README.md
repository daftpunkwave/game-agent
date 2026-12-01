---
description: Abstract attachment storage contracts and local content-addressed media persistence for game-agent.
kind: package-group
---

# attachment

English | [中文](README.zh.md)

## Summary

The `attachment` package group separates attachment admission and storage contracts from concrete disk persistence. `@game-agent/attachment` defines the `ctx.attachments` service interface, strict image and verbatim-file validation helpers, and typed error contracts for agent sessions and providers. `@game-agent/attachment-local` implements that service on the local filesystem using content-addressed blobs and lazy `sharp` image normalization.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>

## Packages

| Package | Role | Entry |
|---|---|---|
| [`@game-agent/attachment`](attachment/README.md) | Abstract `AttachmentStore` service contract, image admission validators, and `AttachmentError` codes | [attachment](attachment/README.md) |
| [`@game-agent/attachment-local`](attachment-local/README.md) | Content-addressed local disk store with lazy `sharp` normalization and request-image caching | [attachment-local](attachment-local/README.md) |

-----

<a id="related-documentation"></a>

## Related documentation

- [Package Groups Overview](../README.md)
- [Session Subsystem](../../docs/subsystems/session.md)
- [Core Subsystem](../../docs/subsystems/core.md)

-----

<a id="dev-note"></a>

## Dev Note

<details>
<summary>Developer notes</summary>

None.

</details>
