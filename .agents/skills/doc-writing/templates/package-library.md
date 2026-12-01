# Template: package-library

Use this template for a package with no plugin surface: its entry exports plain functions, classes, types, or test helpers and registers no kernel plugin in a composition.

## Frontmatter

```yaml
---
description: "What the library lets a caller build, in one or two concrete sentences with consuming packages or searchable domain terms."
kind: "package-library"
---
```

## Skeleton

```markdown
# @game-agent/<name>

English | [中文](README.zh.md)

## Summary

Three to five sentences and at most 100 `wc -w`-style words: what a caller can do with the library, who consumes it, the smallest entry point, and the main boundary.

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

Name the consuming packages or call sites and when a caller should use this library instead of a plugin or sibling helper.

### Entry point

The smallest import-plus-call snippet that works, followed by what success and failure look like. Link [`src/index.ts`](src/index.ts) for exact type and function contracts.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

Design notes, invariants, and a source-map table linking `src/` files.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

Adjacent pages, closest prerequisite first.

-----

<a id="model-experience"></a>
## Model Experience

Only the form verified for this package: canonical blocks when the library formats model prompts/messages/decisions (such as `decision`, `behavior-tree`, `llm-messages`, `model-openai-compatible`), or the audited `None, as ...` / `Indirectly, through ...` + `#### KV Cache effect` form, or an audited exemption in `scripts/verify-doc-standard.ts`.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Current package constraints as top-level bullets, or allowlist the package in `scripts/verify-doc-standard.ts` when genuinely none exist.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
```

## Rules

- Never write profile-install or `game-agent.patch.yml` mount instructions for a library.
- Run `pnpm run verify:translation-pairing --write packages/<group>/<pkg>/README.md` after editing the pair.
