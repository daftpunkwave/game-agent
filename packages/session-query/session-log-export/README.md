---
description: "Web Session-log ZIP download and Markdown copy: authenticated Host routes, complete committed history, browser-owned destinations, and clipboard feedback."
kind: "package-reference"
---

# @game-agent/session-log-export

English | [中文](README.zh.md)

## Summary

Export complete Session history from the Web interface as a ZIP archive or a readable Markdown transcript. The Session Header menu offers download and copy actions, and `/export` starts the same download. ZIP archives include descendant Sessions and referenced attachments, while Markdown copies only the selected Session and its inherited history. Authenticated Host routes prepare both outputs without starting an Agent or model turn. The browser owns the destination and clipboard.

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

Mount this package in a Web composition to add `Copy Session as Markdown` and `Download session log` to the existing Session Header menu. `/export` also starts the download in the browser that acknowledged the command; `/export <path>` returns an error rather than writing a Host file.

### When to choose it

Choose this package for complete, user-requested Session exports. ZIP download requires Session query, persistence, and attachment services; the live Session store is optional and supplies a flush barrier before each live log read. Markdown copy needs Session query and optionally reads persistence metadata for the selected artifact path. Neither operation starts an Agent, retains a Session, or initiates a model request.

### Minimal configuration

Add this row alongside Connection and the human-command registry. The Client manifest requests locale, command UI, context menus, conversation, layout, and renderer modules; layout owns the root overlay seats.

```yaml
- id: session-log-download
  name: '@game-agent/session-log-export'
```

[`src/index.ts`](src/index.ts) defines the configuration boundary.

| Field | Default | Meaning |
|---|---|---|
| `compressionLevel` | `6` | Integer DEFLATE level from 0 through 9 for every ZIP entry; compression uses `fflate` under its MIT license. |

### ZIP download

The browser issues a document-relative `HEAD api/session.export?sessionId=<id>&includeDescendants=true`, then hands the same route to its download manager as `game-agent-session-<id>.zip`. The Host registers `GET` and `HEAD /api/session.export`; `HEAD` returns the preparation status and headers without a body. Omitting `includeDescendants` or setting it to `false` exports only the root log and its attachments.

Each log is canonical JSONL from a persistence read handle: the root uses `session.vN.jsonl` for the current format generation, and descendants use `subagents/<id>/session.vN.jsonl`. Shared images appear once under `media/<digest-or-escaped-id>.<ext>`; streamed files use `files/<digest-prefix>/<digest>/<name>`. Missing or invalid attachment references are listed in `attachments-missing.txt`; integrity and other read failures fail the stream. Unknown event payloads remain in the log but do not trigger attachment reads.

Image IDs matching `sha256:<64 lowercase hexadecimal characters>` use only the digest in their filename. Other IDs retain ASCII letters, digits, `_`, and `-`; every other UTF-16 code unit, including `~`, becomes `~hhhh` with four lowercase hexadecimal digits. A bare 64-character lowercase hexadecimal ID or a Windows device name escapes its first code unit too, avoiding digest collisions and reserved filenames. This mapping is reversible without a manifest; logs and attachment-store reads retain the complete original ID, and deduplication remains keyed by that ID.

A controller shares one pending download per Session. Different Sessions may download concurrently, while one root dialog shows their open entries in initiation order. Closing a dialog does not cancel the download or reopen it on settlement. Switching the displayed Session keeps the dialog intact. Plugin disposal aborts and awaits preflights, but a download already handed to the browser remains browser-owned.

### Markdown copy

The authenticated `GET`/`HEAD /api/session.markdown?sessionId=<id>` route reads one complete live-preferred committed log. Its latest title and transcript come from the same snapshot; optional persistence metadata adds the exact selected artifact path in a fenced `Session file:` block. Human messages are blockquotes, final assistant replies retain their Markdown, and preceding assistant commentary and tool activity are folded into `<details>` sections. Compaction replacements do not remove earlier committed history, and inherited history appears once.

Reasoning, system and developer messages, injected non-human context, request records, and runtime events are omitted. Images and files become readable labels rather than attachment bytes. The pure `formatSessionMarkdown(events, sourcePath?)` export applies the same conversion without storage or plugin work; it preserves input events, handles incomplete turns and code fences, and ends the transcript with exactly one newline. Trailing-newline removal and opening-fence recognition use linear scans so long message text cannot trigger repeated regular-expression backtracking.

One copy operation owns the browser-wide clipboard at a time; a second request joins the first captured Session. Where supported, a promised `ClipboardItem` write starts during the click, retaining user activation while the Host prepares text. Other browsers use the shared clipboard helper after preparation. Separate root toasts report success, preparation failure, or clipboard rejection. The eight locale dictionaries are retained. When the optional feedback UI is mounted, its existing Session feedback form remains available through a separate menu row; opening it does not submit feedback or export a Session.

### Failures

Both routes return `400` for an invalid query, `404` for a missing Session, and sanitized `500` responses for unavailable services or preparation failures. Cancellation is preserved rather than converted to a server error. ZIP failures after the GET starts are reported by the browser download manager, not by the preparation dialog.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

Connection owns authenticated Fetch dispatch, Host/Origin checks, and route disposal. This package owns query validation, live-log flushes, canonical serialization, attachment collection, and response semantics. The ZIP writer uses a 64 KiB byte queue and waits for consumer capacity between compressor pushes; request abort and consumer cancellation stop the producer and close active file streams.

The Client registers only existing context-menu rows and root overlays. Download and copy controllers publish snapshots observed by the menu, modal, and toast; `command/executed` starts a ZIP download only after a successful `/export` acknowledgement. Both controllers cancel pending work and await quiescence on plugin disposal. No product analytics or vendor-account service is required.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Host command, configuration, and export routes |
| [`src/archive.ts`](src/archive.ts) | Logical log serialization, attachments, and bounded ZIP production |
| [`src/markdown.ts`](src/markdown.ts) | Pure committed-history transcript conversion |
| [`src/routes.ts`](src/routes.ts) | Absolute Host paths and document-relative Client routes |
| [`src/client/index.ts`](src/client/index.ts) | Client menu contributions and root overlays |
| [`src/client/controller.ts`](src/client/controller.ts) | Per-Session download state and preflight lifecycle |
| [`src/client/copy-controller.ts`](src/client/copy-controller.ts) | Single pending clipboard operation and outcome classification |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Connection](../../client/connection/README.md) — authenticated Fetch dispatch and browser transport.
- [Session query](../session-query/README.md) — detached live-preferred reads and lineage.
- [Session persistence](../../session/session-persistence/README.md) — logical read handles and artifact metadata.
- [Context menus](../../client/ui-context-menu/README.md) — captured Session Header targets and contributed actions.

-----

<a id="model-experience"></a>
## Model Experience

### Human export and copy controls

#### What the model sees

Nothing. `/export` records a human-command lifecycle but creates no model turn; menu exports and Markdown copies append no Session event. ZIP and clipboard outputs do not enter model history.

#### Token effect

Zero. Neither route or browser control changes a model request.

#### KV Cache effect

None. The log-only command lifecycle and browser operations do not change the derived request prefix.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These are current export boundaries, not a task backlog.

- **Browser-owned destinations** — no Host-path writer or native folder export is provided; accepted downloads and clipboard writes cannot be rolled back by plugin disposal.
- **Preflight-only dialog** — descendant or attachment failures after the GET begins are surfaced by the browser download manager.
- **ZIP32 only** — no ZIP64 records are written. Uncompressed and compressed entry sizes and central-directory size/start offset may reach `0xFFFFFFFF` (`4,294,967,295` bytes); entry count may reach `0xFFFF` (`65,535`). These all-ones fields are ZIP64 placeholders only with corresponding ZIP64 records, not an automatic format switch. UTF-8 entry names may contain `65,535` bytes. Known attachment sizes are checked before reads; actual entry input and compressor output are also counted. Overflow aborts production, releases pending capacity waits and active file streams, and fails the download without a normal ZIP tail, truncation, or automatic retry. These are encoded-field limits, not a four-GiB total-archive cap; fflate retains central-directory metadata and emits the directory plus its 22-byte end record as one final allocation. See [PKWARE APPNOTE](https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT), sections 4.3.7, 4.3.9, 4.3.12, 4.3.16, 4.4.1.4, and 4.5.3.
- **Committed Markdown only** — unsettled live chunks are absent; descendants are ZIP-only, and structural labels are English while authored text remains unchanged.
- **Buffered transcripts and logical logs** — Markdown and its Blob are retained in full, and each logical log is serialized before compression; there is no truncation or additional transcript byte cap. Attachment files and ZIP output remain streamed.
- **Observed source metadata** — `stat` is separate from the committed-log snapshot, so live events can be ahead of the reported artifact; unmaterialized Sessions have no source-path block.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
