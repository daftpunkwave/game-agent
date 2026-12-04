---
description: "Workspace-confined text, Markdown, code, and image previews in the right Sidebar."
kind: "package-reference"
---

# @game-agent/client-ui-sidebar-documentpreview

English | [中文](README.zh.md)

## Summary

Open workspace files in the right Sidebar without leaving the conversation. Plain text, Markdown, and source code load in bounded pages; supported images load as complete bytes. Each preview offers localized loading and failure states, reload, renderer selection, and view preferences. The neighboring file tree retains its expansion, width, and scroll state across preview changes. All preview content, metadata, and local Markdown images are confined to the addressed Session's workspace.

## Table of Contents

- [Use this package](#use-this-package)
- [Supported files](#supported-files)
- [Workspace isolation](#workspace-isolation)
- [Navigation and lifetime](#navigation-and-lifetime)
- [Understand the implementation](#understand-the-implementation)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

## Use this package

The [Web bundle](../../bundle/web-app/README.md) mounts this package as `ui-sidebar-documentpreview`. Its Host entry is inert; the browser entry requires the workspace-file Remote namespace, resource model, right Sidebar, locale, slots, and file-drag service. It contributes no Host configuration or model tools.

The `text` tab type claims valid Session-scoped `game-agent-resource://file/session/<sessionId>/<path>` addresses at fallback priority. A more specific registered tab type can take precedence. The navigation address remains the tab's identity, while `resourceAddress` selects the workspace-confined metadata variant held by the Sidebar. A bare absolute address without a Session is not claimed.

## Supported files

| Content | Behavior |
|---|---|
| Plain text and unknown text suffixes | UTF-8 pages, source-line navigation, wrapping, and load-more controls |
| Markdown | Incremental document rendering, code blocks, YAML frontmatter, and safe local images |
| Source code | Shared syntax highlighting, line numbers, copying without line numbers, and optional wrapping |
| PNG, JPEG, GIF, WebP, BMP, ICO, SVG | Static-image Blob URLs, fit-width or fixed zoom, and overflow panning |
| HTML | Selectable source only; no HTML execution or iframe preview |
| Known unsupported binary containers | Unsupported-content state without a content read |

The renderer menu appears only when alternatives exist. Markdown and source files can switch to plain text. Images have no text alternative except SVG, whose source is readable text. SVG bytes enter only an `<img>` Blob URL, never the application's DOM or an iframe. Replacing or unmounting an image revokes its Blob URL.

A leading YAML frontmatter block is displayed above Markdown as a field list. Invalid YAML remains verbatim; an unterminated block stays Markdown. The parser is loaded lazily and never edits the source file.

## Workspace isolation

Text requests use `workspaceFiles.read(..., { offset, workspaceOnly: true }, signal)`. Images use `readBytes(..., { workspaceOnly: true }, signal)`. Metadata and watches use `statPreview` and `changesPreview` through the `?workspaceOnly=1` resource variant. The [Workspace Files service](../../api/workspace-files/README.md) resolves and checks canonical targets against the addressed Session's workspace root, including ancestor directory links. General filesystem reads retain their separate existing contract.

Local Markdown image destinations are decoded once, exclude query and fragment suffixes, and resolve beside the source file through bounded `readBytes` calls with `baseFile` and `workspaceOnly: true`. They never use the general file-media route. At most 16 distinct images load with two concurrent reads, a 2 MiB limit per image, and a 32 MiB aggregate limit. Partial reads and failed destinations remain alt text. Successfully read local images join the preview's resource dependencies, so Host-backed changes can reload the document. Closing or replacing the document cancels pending reads and revokes retained URLs. HTTP(S) images follow the shared Markdown primitive's network policy; raw HTML is omitted.

## Navigation and lifetime

Selecting a file in the Files tab opens its preview beside the tree when the pane has room, or in the default Sidebar placement. The preview's fixed frame renders the existing `sidebar.files.navigator` and `sidebar.files.navigator.toggle` Factories. Opening another file from that navigator replaces the current preview tab without discarding the pane's file tree, expansion, width preference, or scroll position. The Files tab remains available for returning to the full file list.

Each preview retains its accumulated pages, source version, selected renderer, wrapping, scroll preference, and loading state by tab id. Manual reload retires previous requests and preserves the view preference. Automatic refresh responds to Host metadata changes; missing files and failed reads show localized explanations without silently treating stale content as current. Tab closure aborts its lifetime and drops retained content. Docking and floating do not end an open tab's lifetime.

`openResource(address, { params: { line } })` carries a one-based source line. Plain-text and code renderers load sequential pages until that line or EOF, then answer the navigation revision once. Markdown and image renderers acknowledge line navigation without moving their content. A compaction-summary tab displays the Markdown supplied by a Chat row without reading a file.

## Understand the implementation

<details>
<summary>Source layout — click to expand</summary>

- [src/client/index.ts](src/client/index.ts) registers the preview registry, tab bodies, titles, dictionaries, and readers.
- [src/client/definition.ts](src/client/definition.ts) owns address recognition and confined resource pinning.
- [src/client/PreviewFrame.tsx](src/client/PreviewFrame.tsx) keeps the header and file navigator stable across loading states.
- [src/client/TextPreview.tsx](src/client/TextPreview.tsx), [face.ts](src/client/face.ts), and [store.ts](src/client/store.ts) own content loading and per-tab view state.
- [src/client/document/registry.ts](src/client/document/registry.ts) selects renderers; [resource-group.ts](src/client/document/resource-group.ts) owns confined dependency subscriptions.
- [src/client/markdown/path-images.ts](src/client/markdown/path-images.ts) owns bounded local image loading and cancellation.
- [src/client/image/ImageBody.tsx](src/client/image/ImageBody.tsx) and [zoom/store.ts](src/client/zoom/store.ts) own image viewing and retained zoom preferences.
- [tests/](tests/) covers rendering, navigation, failure states, refresh, resource ownership, and disposal. The [browser regression](../../../apps/web/tests/document-preview.e2e.ts) exercises the compiled Web profile through a real browser.

</details>

## Model Experience

None, as this browser-only viewer registers no model tool, prompt section, or Session event. Previewed file content does not enter model requests.

#### KV Cache effect

No direct effect; file viewing and reload remain outside the model turn.

## Known Limitations and Deferred Work

- **Read-only preview:** no file editing, spreadsheet grid, Office conversion, PDF viewer, or executable HTML preview. Unsupported binary formats receive an explicit explanation.
- **Bounded content:** text pages and complete images obey Host read limits. Deep source-line navigation reads preceding pages; arbitrary binary data is never guessed to be text.
- **Transient view state:** content buffers and Blob URLs are not persisted. Restored tabs fetch again; scroll preferences describe pixel offsets, not semantic paragraph positions.
- **Local Markdown images:** unsupported suffixes, absolute/protocol destinations, failed reads, and budget overflow remain alt text. There is no Host file-read bridge for document scripts or styles.

### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
