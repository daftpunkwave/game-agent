# Template: package-bundle

Use this template for a package whose manifest declares `gameAgent.bundle.patch` (`packages/bundle/base` and `packages/bundle/headless`).

## Frontmatter

```yaml
---
description: "What the bundle layer adds to a game-agent --profile surface, for users composing or customizing a profile."
kind: "package-bundle"
---
```

## Skeleton

```markdown
# @game-agent/<name>

English | [中文](README.zh.md)

## Summary

Three to five sentences and at most 100 `wc -w`-style words: what a profile gains from this layer, which profile templates include it, how a user selects or boots it, and the main boundary.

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

### Using this bundle in a profile

Show the exact `package.json` `gameAgent.profile.bundles` declaration and `game-agent --profile ...` command verified against `apps/cli/src/args.ts` and `packages/boot/app-boot/src/profile.ts`.

### What you get

The observable rows and capabilities this layer inserts, linking the packages that own each row.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The patch document (`game-agent.patch.yml`), row override semantics, platform gating (`!!js`), and a source-map table.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

Adjacent pages: the group map, `app-boot`, and related bundles.

-----

<a id="model-experience"></a>
## Model Experience

Bundle layers normally use `Indirectly, through ...` + `#### KV Cache effect`, naming the inserted rows' packages as the owners of model-facing behavior (plus any persona/prompt override configured by the bundle itself).

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Current constraints: override replacement semantics, platform gating, and conflict rules.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
```

## Rules

- Only packages declaring `gameAgent.bundle.patch` in `package.json` use this template.
- Do not invent non-existent `game-agent plugin add` subcommands; document the real `gameAgent.profile.bundles` manifest and `--profile` / `--from-default-profile` / `--patch` flags implemented in `apps/cli`.
- Run `pnpm run verify:translation-pairing --write packages/<group>/<pkg>/README.md` after editing the pair.
