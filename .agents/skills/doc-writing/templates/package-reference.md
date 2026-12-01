# Template: package-reference

Use this template for a package whose entry is a kernel plugin (`apply` export, default service export, or exported kernel `Service` subclass). This is the default for `packages/<group>/<pkg>/README.md`.

## Frontmatter

```yaml
---
description: "What the package lets a reader choose, configure, or debug, in one or two concrete sentences with searchable domain terms."
kind: "package-reference"
---
```

## Skeleton

```markdown
# @game-agent/<name>

English | [中文](README.zh.md)

## Summary

Three to five sentences and at most 100 `wc -w`-style words on what a user, operator, or developer can do with the package: outcomes, when to choose it, main cost, and most important boundary.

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

One orienting sentence: the common path.

### When to choose it

Choose or avoid the package: one paragraph naming the deciding conditions and any sibling provider or fallback package.

### Minimal configuration

The smallest mount or setup that works (YAML patch row or `ctx.plugin(...)` snippet), plus a config table when the plugin accepts configuration fields. Link [`src/index.ts`](src/index.ts) (or the config file) as the authoritative field definition.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Overall design concept, component architecture, and dataflow — enough to understand how the package works without restating JSDoc line by line.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Entry point and exported surface |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

Three to five adjacent pages, closest prerequisite first, with a short phrase for each.

-----

<a id="model-experience"></a>
## Model Experience

Either canonical blocks (`### <entry>`, `#### What the model sees`, `#### Token effect`, `#### KV Cache effect`) for packages that directly contribute model context/tools/prompts, OR one audited short form (`None, as ...` / `Indirectly, through ...`) followed by `#### KV Cache effect` and one non-empty paragraph.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

One orienting sentence, then top-level bullets naming current package constraints, or allowlist the package in `scripts/verify-doc-standard.ts` if it genuinely has none.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
```

## Rules

- Verify every exported symbol, `ctx.<key>`, event name, and config field against actual `src/` files.
- Keep `## Model Experience` and `## Known Limitations and Deferred Work` as the final two H2 sections, with `### Dev Note` nested under limitations.
- Run `pnpm run verify:translation-pairing --write packages/<group>/<pkg>/README.md` after editing the pair.
