---
description: "Zero-dependency bounded retention primitives (ItemRetainer, TextRetainer) with exact omission metadata, UTF-8/surrogate boundary safety, and notice formatters."
kind: "package-library"
---

# @game-agent/output-retention

English | [中文](README.zh.md)

## Summary

`@game-agent/output-retention` provides zero-dependency bounded retention primitives for tool outputs that must cap context size. `ItemRetainer<T>` keeps the first `maxItems` logical units (`head`) and reports exact `seen`, `kept`, and `Omitted` counts, while `TextRetainer` bounds byte-oriented streams (`head`, `tail`, or `headTail`) and trims partial UTF-8 sequences at cuts without introducing replacement characters at boundaries. `describeOmitted`, `formatRetentionNotice`, and `truncateWithoutSplittingSurrogatePair` standardize omission wording and safe UTF-16 truncation while leaving tool recovery wording to callers.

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

Use `@game-agent/output-retention` (consumed by `@game-agent/tool-fs-search`, `@game-agent/tool-str-replace-editor`, `@game-agent/tool-jobs`, `@game-agent/tool-bash-persistent`, `@game-agent/tool-pwsh-persistent`, `@game-agent/session-reference`, and `@game-agent/spill-policy`) whenever a tool caps returned items or stdout/body bytes. It is a plain library with no kernel plugin interface.

### Entry point

Construct `ItemRetainer` or `TextRetainer` with a non-negative integer budget, feed units or chunks via `push()`, and call `finish()` for the retained output and exact omission metadata. See [`src/index.ts`](src/index.ts) for all strategy types and helpers.

```ts
import { TextRetainer, formatRetentionNotice } from '@game-agent/output-retention'

const retainer = new TextRetainer({ kind: 'headTail', headBytes: 1024, tailBytes: 1024 })
retainer.push('command output chunk\n')
const result = retainer.finish()
const footer = formatRetentionNotice(
  { scope: 'bash stdout', strategy: 'headTail', unit: 'bytes', limit: { head: 1024, tail: 1024 }, kept: Buffer.byteLength(result.text), omitted: result.omittedBytes },
  () => 'Read the spill file for full output.',
)
```

Constructors throw if any budget (`maxItems`, `maxBytes`, `headBytes`, `tailBytes`) is negative or non-integer. `finish()` reports `omitted.kind === 'exact'` whenever budget or boundary trimming omitted content, or `'none'` otherwise.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains bounded suffix buffering, UTF-8 cut trimming, and omission accounting; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`ItemRetainer` stores up to `maxItems` items and increments `seen` and `omittedCount` on subsequent pushes so `finish()` always returns exact omission counts. `TextRetainer` encodes string chunks with `TextEncoder` and accumulates prefix chunks up to `prefixCap` while maintaining a sliding `suffixChunks` queue bounded near `suffixCap` by dropping whole leading chunks and trimming excess head bytes from a single oversized chunk. At `finish()`, when `omittedAt(total) === 0`, prefix and suffix are concatenated and decoded together so a code point spanning the artificial split stays intact; when bytes were omitted, `trimTrailingPartialUtf8` and `trimLeadingContinuationUtf8` trim incomplete boundary bytes and adjust `omittedBytes.count` to match the bytes actually decoded. `truncateWithoutSplittingSurrogatePair` drops a trailing lone high surrogate (`\uD800`–`\uDBFF`) at `maxChars`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `ItemRetainer`, `TextRetainer`, `describeOmitted`, `formatRetentionNotice`, `truncateWithoutSplittingSurrogatePair`, and result types |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/spill-policy`](../../spill/spill-policy/README.md) — token-budget spill policy building on `output-retention` primitives.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through tool packages (`@game-agent/tool-fs-search`, `@game-agent/tool-bash-persistent`, `@game-agent/tool-pwsh-persistent`, `@game-agent/spill-policy`), `TextRetainer`, `ItemRetainer`, and `formatRetentionNotice` bound model-facing tool outputs and append neutral `Omitted <n> <unit>.` notices paired with tool-owned recovery advice without conflating budget truncation with upstream errors.

#### KV Cache effect

None, as `@game-agent/output-retention` formats per-invocation tool result payloads rather than persistent system-prompt prefixes or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the bounded-memory retention design:

- **`head`-only item retention**: `ItemRetainer` supports only `kind: 'head'` (`maxItems`); windowed or grouped item budgets are not implemented.
- **Full-stream pass required for `tail` and `headTail`**: `TextRetainer` must observe every chunk through stream end before emitting `tail` or `headTail` results at `finish()`.
- **No repair of pre-existing malformed UTF-8/surrogates**: `TextRetainer` and `truncateWithoutSplittingSurrogatePair` avoid introducing split sequences at their own cuts, but leave malformed interior UTF-8 bytes or pre-existing unpaired surrogates untouched.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
