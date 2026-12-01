---
description: "Composable persona plugin (persona): registers scoped system-prompt prefix and suffix overrides, complete-prompt mode, and runtime-context suppression on ctx.systemPrompt."
kind: "package-reference"
---

# @game-agent/persona

English | [中文](README.zh.md)

## Summary

`@game-agent/persona` is a Kernel function plugin (`name = 'persona'`) that injects `ctx.systemPrompt` to register scoped `deployment:persona-prefix` and `deployment:persona-suffix` prompt sections. It supports strict `{{...}}` variable interpolation, a `complete` mode that suppresses all other sections, and an `includeRuntimeContext` flag to omit dynamic runtime-context snapshots. Choose this package inside preset compositions or profile overlays when different Agents need distinct personas without duplicating `system-prompt` configuration. Disposing the plugin fiber cleanly restores any inherited deployment or parent-scope persona definitions.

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

Mount `@game-agent/persona` inside an Agent's scope or preset plugin list to override the deployment persona prefix, suffix, or runtime-context policy.

### When to choose it

Use `@game-agent/persona` when an Agent preset or scope needs its own system prompt persona rather than the global `personaPrefix` and `personaSuffix` configured on [`@game-agent/system-prompt`](../../core/system-prompt/README.md). Omitting or emptying `suffix` shadows any inherited deployment suffix away.

### Minimal configuration

Configure `prefix` (required) and optional overrides in Kernel YAML:

```yaml
- id: persona
  name: '@game-agent/persona'
  config:
    prefix: 'You are a focused specialist working in {{cwd}}.'
    suffix: ''
    complete: false
    includeRuntimeContext: true
```

| Field | Type | Default | Description |
|---|---|---|---|
| `prefix` | `string` | Required | Template rendered as `deployment:persona-prefix`; empty text omits the section |
| `suffix` | `string` | `''` | Template rendered as `deployment:persona-suffix`; empty text shadows inherited suffixes |
| `complete` | `boolean` | `false` | When `true`, suppresses the suffix and every other system-prompt section |
| `includeRuntimeContext` | `boolean` | `true` | When `false`, calls `ctx.systemPrompt.suppressRuntimeContext()` for the scope |

See [`src/index.ts`](src/index.ts) for `Config` and `apply()`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how scoped section registration and disposal restoration work; configuration is covered in [Use this package](#use-this-package).

### Design concept

`apply(ctx, config)` registers two sections on `ctx.systemPrompt`: `PERSONA_PREFIX_SECTION` (`deployment:persona-prefix`) at `DEPLOYMENT_PERSONA_PREFIX` order with `complete: config.complete ?? false`, and `PERSONA_SUFFIX_SECTION` (`deployment:persona-suffix`) at `DEPLOYMENT_PERSONA_SUFFIX` order with `text: config.suffix ?? ''`. If `includeRuntimeContext` resolves to `false`, it also calls `ctx.systemPrompt.suppressRuntimeContext()`. Because every registration is bound to `ctx`, fiber disposal removes only this plugin's overrides and reveals any inherited or earlier same-scope persona definitions.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, `Config` schema, `apply()`, and re-exported `PERSONA_PREFIX_SECTION` / `PERSONA_SUFFIX_SECTION` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/system-prompt`](../../core/system-prompt/README.md) — required `ctx.systemPrompt` registry assembling sections, variable interpolation, and runtime context.
- [`@game-agent/agent-preset`](../agent-preset/README.md) — declarative preset rows that commonly include `@game-agent/persona`.
- [`@game-agent/agent-preset-registry`](../agent-preset-registry/README.md) — mounts presets in isolated scopes where persona overrides take effect.

-----

<a id="model-experience"></a>
## Model Experience

### `persona` system prompt sections

#### What the model sees

Renders the interpolated `prefix` string as `deployment:persona-prefix` and `suffix` as `deployment:persona-suffix` around core and tool guidance; when `complete: true`, only `prefix` appears in the system prompt, and when `includeRuntimeContext: false`, dynamic runtime-context snapshots are omitted.

#### Token effect

Proportional to the rendered `prefix` and `suffix` lengths, or reduced significantly when `complete: true` or `includeRuntimeContext: false` drops other sections and dynamic snapshots.

#### KV Cache effect

Preserves KV Cache across turns as long as interpolated `{{...}}` variables remain stable and the persona plugin stays mounted for the session; toggling `persona` mid-session alters the system-prompt prefix.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Verified constraints of `@game-agent/persona`:

- Strict template interpolation: `{{...}}` placeholders in `prefix` and `suffix` interpolate strictly against registered `ctx.systemPrompt` variables, causing prompt assembly to fail if a variable is missing.
- `complete: true` suppresses all sibling sections: enabling `complete` drops `deployment:persona-suffix` along with every tool, skill, and guidance section registered in `ctx.systemPrompt`.
- Requires `ctx.systemPrompt`: `@game-agent/persona` injects `['systemPrompt']` and cannot activate without `@game-agent/system-prompt`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
