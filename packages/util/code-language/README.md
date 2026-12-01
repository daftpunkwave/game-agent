---
description: "Single file-extension to syntax-highlighting language table shared by Client code previews and Host read tool language hints."
kind: "package-library"
---

# @game-agent/util-code-language

English | [中文](README.zh.md)

## Summary

`@game-agent/util-code-language` owns the single file-extension to syntax-highlighting language table shared by **game-agent** Client code/diff previews and the Host read tool (`@game-agent/tool-fs`). `languageForPath` maps a path's final extension case-insensitively to a canonical grammar ID (`typescript`, `shellscript`, `markdown`), while `readLangHintForPath` returns the shorter persisted `lang` hint (`ts`, `sh`, `md`, `ps1`) expected by recorded sessions. Unrecognized suffixes, extensionless filenames such as `Makefile`, and certificate/lock extensions return `undefined` so surfaces fall back to plain text.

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

Use `@game-agent/util-code-language` (consumed by `@game-agent/tool-fs` and Client code preview registries) whenever mapping a filename to a highlighter grammar ID (`languageForPath`), reading the list of supported suffixes (`CODE_HIGHLIGHT_EXTENSIONS`), or emitting a persisted read-card `lang` hint (`readLangHintForPath`). It is a pure lookup library with no kernel plugin interface.

### Entry point

Pass a filename or POSIX/Windows path to `languageForPath` or `readLangHintForPath`. See [`src/index.ts`](src/index.ts) for the complete extension table.

```ts
import { CODE_HIGHLIGHT_EXTENSIONS, languageForPath, readLangHintForPath } from '@game-agent/util-code-language'

languageForPath('C:\\dir\\main.PS1') // 'powershell'
readLangHintForPath('src/app.tsx') // 'tsx'
languageForPath('.gitignore') // undefined
CODE_HIGHLIGHT_EXTENSIONS.includes('ts') // true
```

Both helpers return `undefined` when the final path segment lacks a recognized extension; callers treat `undefined` as plain text.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how lookup isolation and short-ID compatibility work; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`LANGUAGE_EXTENSIONS` groups lowercase extensions (without leading dots) under canonical Shiki-compatible grammar IDs and builds `LANGUAGES` as a `Map` so `Object.prototype` keys such as `foo.constructor` or `foo.__proto__` miss safely instead of resolving inherited properties. `extensionForPath` scans after the last `/` or `\` and takes the lowercase suffix after the final dot, so `.env` maps to `dotenv` while unlisted dotfiles return `undefined`. `readLangHintForPath` checks `READ_LANG_BY_EXTENSION` overrides (`tsx`, `jsx`, `tf`, `tfvars`, `gradle`) before falling back to `SHORT_BY_LANGUAGE` to preserve persisted session hints.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `CODE_HIGHLIGHT_EXTENSIONS`, `languageForPath`, `readLangHintForPath`, and extension lookup tables |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/tool-fs`](../../fs/tool-fs/README.md) — Host read tool persisting `readLangHintForPath` hints.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-fs`, `readLangHintForPath` supplies the short `lang` hint persisted on read tool results without embedding full language tables in model prompts.

#### KV Cache effect

None, as `@game-agent/util-code-language` contains static deterministic lookup tables and injects no prompt instructions or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the deliberately curated extension registry:

- **Extension-based lookup only**: Detection inspects only the final dot suffix of the basename; extensionless filenames (`Makefile`, `Dockerfile`) and content-based language sniffing are unsupported.
- **Curated non-exhaustive list**: Only extensions listed in `LANGUAGE_EXTENSIONS` resolve; certificate and lock suffixes (`pem`, `crt`, `key`, `cer`, `lock`) and unlisted extensions stay `undefined`.
- **Frozen persisted `lang` hints**: `READ_LANG_BY_EXTENSION` and `SHORT_BY_LANGUAGE` values are pinned to match previously recorded session records and cannot be renamed without migrating consumers.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
