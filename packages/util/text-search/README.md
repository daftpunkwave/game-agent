---
description: "Multilingual, width- and diacritic-insensitive TextSearchIndex over in-memory lists combining word-start fuzzy ranking and substring matching."
kind: "package-library"
---

# @game-agent/util-text-search

English | [中文](README.zh.md)

## Summary

`@game-agent/util-text-search` provides `TextSearchIndex<T>` and `localizedValues` for multilingual fuzzy filtering over in-memory lists. Each item supplies `fuzzy` keys (short names, titles, labels) matched as prefixes, substrings, or word-start `fuzzysort` subsequences, plus `substring` keys (descriptions, paths, opaque IDs) matched only as contiguous substrings. Normalization strips width variants (`NFKC`), `U+0300`–`U+036F` combining diacritics, and stroked Latin letters (`ł`, `ø`, `đ`, `ð`, `ı`, `ħ`, `ŧ`), while treating camel-case humps and CJK/Kana/Hangul characters as word starts. Multi-term queries require every term to match and break score ties by build order.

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

Use `@game-agent/util-text-search` (consumed by `@game-agent/session-reference` and UI command/item pickers) whenever filtering an immutable list across multiple locales or scripts without scattered false-positive subsequences in long descriptions. It is a plain in-memory search library with no kernel plugin interface.

### Entry point

Construct `new TextSearchIndex(items, keys)`, call `search(query)` for ranked matches, and call `update(nextItems, keys)` to reuse preparations for unchanged strings when items change. See [`src/index.ts`](src/index.ts) for exact signatures.

```ts
import { TextSearchIndex, localizedValues } from '@game-agent/util-text-search'

const index = new TextSearchIndex(entries, (item) => ({
  fuzzy: [...localizedValues(item.title), item.id],
  substring: [item.description],
}))
const results = index.search('cpt')
```

Blank queries or queries containing only combining marks return the original `items` array by reference; callers must not mutate `items` or item keys in place after indexing.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains key normalization, word-start subsequence gating, and scoring tiers; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`TextSearchIndex` prepares key strings once into `Preparations` (`fuzzy` and `substring` maps); `update()` copies cached preparations for strings still present and drops removed strings so `fuzzysort`'s global target cache is bypassed and memory stays bounded. `strip()` preserves letter case while folding NFKD/NFKC widths, `U+0300`–`U+036F` diacritics, and stroked characters so `wordStart()` still detects camel-case boundaries alongside separators and unspaced scripts (`Han`, `Hira`, `Kana`, `Hang`). Each whitespace-separated query term scores by its best tier (`FUZZY_PREFIX = 4`, `FUZZY_SUBSTRING = 3`, `FUZZY_SUBSEQUENCE = 2 + min(score, 0.99)`, `SUBSTRING = 1`), lazily preparing `fuzzysort` tails per matching word start.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SearchKeys`, `localizedValues`, and `TextSearchIndex` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/package-manifest`](../package-manifest/README.md) — defines `LocalizedText` consumed by `localizedValues`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/util-text-search` ranks in-memory candidate lists for pickers and references with no model-facing prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/util-text-search` emits no prompt content or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the immutable in-memory index design:

- **No in-place list mutation**: `TextSearchIndex` holds `items` by reference without re-reading keys during `search()`; callers must construct a new index via `update()` when items change.
- **Conjunctive whitespace-delimited terms only**: `search()` splits queries on whitespace and requires every term to match; boolean OR operators and quoted phrases are unsupported.
- **Preserves non-combining script marks**: Only `U+0300`–`U+036F` combining marks and listed stroked Latin letters are stripped so kana voicing and Indic vowel signs remain distinct.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
