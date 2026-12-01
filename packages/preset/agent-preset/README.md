---
description: "Declarative Kernel YAML row (AgentPreset) that submits a preset definition (id, display fields, and un-evaluated child plugin entries) to ctx.agentPresets."
kind: "package-reference"
---

# @game-agent/agent-preset

English | [中文](README.zh.md)

## Summary

`@game-agent/agent-preset` provides the `AgentPreset` service plugin used to declare named capability compositions in Kernel YAML. Marking itself with `EntryGroup.key = true`, it preserves child plugin `!!js` expressions until `@game-agent/agent-preset-registry` mounts the preset inside an isolated scope. Choose this package whenever defining selectable agent presets in configuration files rather than registering them imperatively in TypeScript. Individual child plugin validation runs inside the registry during activation, not inside this wrapper schema.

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

Add an `@game-agent/agent-preset` row for each selectable preset alongside `@game-agent/agent-preset-registry`.

### When to choose it

Use `@game-agent/agent-preset` to declare presets in profile YAML patches or root compositions. For imperative registration or runtime preset switching, call `ctx.agentPresets.register()` on [`@game-agent/agent-preset-registry`](../agent-preset-registry/README.md) directly.

### Minimal configuration

Declare a preset row in Kernel YAML (each `plugins` element uses ordinary Kernel loader entry syntax):

```yaml
- id: preset-minimal
  name: '@game-agent/agent-preset'
  config:
    id: minimal
    name: Minimal
    description: Lightweight preset without optional tools
    order: 3
    plugins:
      - name: '@game-agent/persona'
        config:
          prefix: 'You are a focused assistant.'
```

| Field | Type | Default | Description |
|---|---|---|---|
| `id` | `string` | Required | Unique preset identifier registered on `ctx.agentPresets` |
| `name` | `string` | `undefined` | Optional display name shown in UI rosters |
| `description` | `string` | `undefined` | Optional one-line description for the preset |
| `order` | `number` | `undefined` | Optional numeric sort priority in roster listings |
| `plugins` | `PresetDefinition['plugins']` | Required | Child Kernel plugin rows (`EntryOptions` with optional `id` and `!!js` `disabled`) |

See [`src/index.ts`](src/index.ts) for `Config` and `AgentPreset`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains deferred child evaluation and registration lifecycle; usage is covered in [Use this package](#use-this-package).

### Design concept

`AgentPreset` declares `static inject = ['agentPresets']` and sets `static readonly [EntryGroup.key] = true` so `@game-agent/kernel-loader` treats `config.plugins` as an un-evaluated group rather than immediately activating rows or resolving `!!js` expressions in the root context. During `[Service.init]()`, the service yields the disposer returned by `this.ctx.agentPresets.register(this.config)`. Removing or updating the YAML row runs that disposer, unregistering the preset from new selections while existing Agents bound to earlier revisions keep running until disposed.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `AgentPreset` default service class, `EntryGroup.key` marker, and `Config` schema |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/agent-preset-registry`](../agent-preset-registry/README.md) — required registry that validates, mounts, and serves registered presets.
- [`@game-agent/persona`](../persona/README.md) — common child row inside `plugins` for scoped system prompt prefixes.
- [`@game-agent/kernel-loader`](../../kernel/loader/README.md) — `EntryGroup.key` mechanism preserving child expressions until preset mount.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through [`@game-agent/agent-preset-registry`](../agent-preset-registry/README.md), which mounts the child tool and prompt plugins listed in `plugins` into each Agent's isolated scope.

#### KV Cache effect

None directly; KV Cache stability depends on the child plugins inside `plugins` and remains fixed after a session begins its first turn.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Verified constraints of `@game-agent/agent-preset`:

- Shallow schema check at load time: `AgentPreset.Config` validates `plugins` only as `z.array(z.any()).required()`, delegating entry shape checks (`entryListProblem`) and child plugin loading diagnostics to `AgentPresetRegistry.register()`.
- Requires `ctx.agentPresets`: activation waits for `@game-agent/agent-preset-registry` to be mounted in the same context.
- Disposing a preset row does not terminate or migrate live Agents that already bound that preset revision.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
