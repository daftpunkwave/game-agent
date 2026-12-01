---
description: "System prompt assembly plugin (@game-agent/system-prompt): manages ordered prompt sections, strict variable interpolation, dynamic runtime-context snapshots, and tool ordering."
kind: "package-reference"
---

# @game-agent/system-prompt

English | [中文](README.zh.md)

## Summary

`@game-agent/system-prompt` provides `ctx.systemPrompt` (`SystemPrompt`), the scoped registry that assembles ordered system-prompt sections, dynamic runtime-context snapshots, strict `{{variable}}` templates, and ordered tool schemas before each model step. Plugins contribute sections (`section()`), contexts (`context()`), variables (`variable()`), and tool providers (`tools()`) scoped via `@game-agent/scope`, while deployment config sets `personaPrefix`, `personaSuffix`, `toolOrder`, `includeRuntimeIdentity`, and `includeRuntimeContext`. Choose this package in any Kernel agent composition. Missing variables or duplicate `complete` sections fail assembly explicitly rather than silently dropping text.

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

Mount `@game-agent/system-prompt` once alongside `@game-agent/session-projection` so `@game-agent/tools`, `@game-agent/agent-loop`, and capability plugins can register prompt sections and runtime context.

### When to choose it

Choose `@game-agent/system-prompt` for every Kernel-based agent loop needing modular, scope-layered system prompts, central section ordering (`getSectionOrder()`, `getContextOrder()`), and durable system admission tracking (`system/message` updates).

### Minimal configuration

Mount `@game-agent/system-prompt` in Kernel YAML with optional identity, persona, runtime-context, and tool-ordering controls:

```yaml
- id: system-prompt
  name: '@game-agent/system-prompt'
  config:
    includeRuntimeIdentity: true
    includeRuntimeContext: true
    personaPrefix: ''
    personaSuffix: ''
```

| Field | Type | Default | Description |
|---|---|---|---|
| `includeRuntimeIdentity` | `boolean` | `true` | Registers `rig:identity` (`'You are an AI agent powered by game-agent.'`) at `RUNTIME_IDENTITY` order |
| `includeRuntimeContext` | `boolean` | `true` | When `false`, suppresses optional `context()` snapshots in the global scope |
| `personaPrefix` | `string` | `''` | Template registered as `deployment:persona-prefix` (`PERSONA_PREFIX_SECTION`) |
| `personaSuffix` | `string` | `''` | Template registered as `deployment:persona-suffix` (`PERSONA_SUFFIX_SECTION`) |
| `toolOrder` | `string[]` | `undefined` | Explicit tool name order; must include `'<unlisted-tools>'` (`TOOL_ORDER_REST`) once when supplied |

See [`src/index.ts`](src/index.ts) for `SystemPrompt`, `Config`, `PromptSectionOrderName`, and `system-prompt/*` events.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how scoped layers, waterfall assembly, and durable admissions work; configuration is covered in [Use this package](#use-this-package).

### Design concept

`SystemPrompt` (`inject = ['sessionProjections']`) stores registrations in `ScopedLayers` (`PromptLayer`), where child scopes inherit ancestor sections, contexts, variables, and suppressors while shadowing matching names. On `assemble(context)`, it collects visible contributions, runs the scoped `system-prompt/assemble` waterfall, restores any registered `complete` section exclusively, validates `toolOrder` against known tool names, and interpolates strict `[a-z][a-z0-9_]*` `{{variable}}` references (`renderPrompt()`). `assembleSystemAdmission()` compares current rendered sections against `sectionAdmissionsDefinition` (`sectionAdmissions`) in the session log so `PromptAssembly.systemUpdates()` emits only initial, replacement, or retirement `system/message` updates needed for durable transcript consistency.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SystemPrompt` (`ctx.systemPrompt`), `Config`, `SECTION_ORDERS`, `CONTEXT_ORDERS`, and `assemble()` |
| [`src/admission.ts`](src/admission.ts) | `assembleSystemAdmission()` and `assertDistinctSections()` emitting diff-based `SystemUpdate` writes |
| [`src/projection.ts`](src/projection.ts) | `sectionAdmissionsDefinition` folding committed `system/message` admissions from the session log |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/core/`](../README.md) — group overview of runtime and loop packages.
- [`@game-agent/agent-loop`](../agent-loop/README.md) — calls `systemPrompt.assemble()` and commits `systemUpdates` before each model request.
- [`@game-agent/tools`](../tools/README.md) — registers the tool-schema provider on `ctx.systemPrompt.tools()`.
- [`@game-agent/persona`](../../preset/persona/README.md) — preset plugin overriding `deployment:persona-prefix` and `deployment:persona-suffix`.

-----

<a id="model-experience"></a>
## Model Experience

### `renderPrompt()`, `renderContextSnapshot()`, and `systemUpdates()`

#### What the model sees

Models receive ordered `system/message` sections (`RUNTIME_IDENTITY` through `DEPLOYMENT_PERSONA_SUFFIX`) rendered from interpolated sections, ordered `ToolSchema[]` definitions (lexicographic by `compareCodeUnits` or `toolOrder`), and dynamic runtime-context snapshots (`WORKING_DIRECTORY`, `SANDBOX_POLICY`, etc.) formatted as user-role context messages.

#### Token effect

Non-empty sections and active runtime-context snapshots contribute proportional system and user-message tokens; `systemUpdates()` avoids re-emitting unchanged sections on subsequent steps while emitting replacement or retirement notices when sections change or unload.

#### KV Cache effect

Keeping stable instructions in `PromptSection` (sorted by `SECTION_ORDERS`) and volatile environment state in `PromptContext` preserves the `system/message` KV Cache prefix across turns unless a section mutates, retires, or enables `complete`.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints enforce deterministic assembly and strict variable resolution:

- **Strict `{{variable}}` interpolation**: Any undefined, unknown, or malformed `{{...}}` placeholder in a section with `interpolate !== false` fails assembly rather than leaving raw braces.
- **`toolOrder` requires `<unlisted-tools>`**: Supplying `Config.toolOrder` without `TOOL_ORDER_REST` (`'<unlisted-tools>'`), with duplicates, or naming unregistered tools throws during startup or assembly.
- **At most one active `complete` section**: Registering more than one effective `complete: true` section in a scope causes `assemble()` to fail.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
