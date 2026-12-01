---
description: "Model-facing skill loader plugin registering the skill tool, digest-deduplicated <available_skills> session catalogs, and /<name> user gesture expansion."
kind: "package-reference"
---

# @game-agent/tool-skill

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-skill` connects `ctx.skills` to the agent loop by registering the `skill` tool on `ctx.tools` and attaching two `agent/pre-step` listeners. The first expands `/<name>` user gestures (`source.kind === 'user'`) for user-invocable skills into injected `skill-invocation` `<skill_content>` messages. The second publishes or updates a digest-deduplicated `<available_skills>` session catalog (`SkillCatalogSource`) whenever the `skill` tool belongs to this plugin and visible model-invocable skills change. Skills omitted via `excludedSkills` or masked from `ctx.tools` are hidden from both catalog and invocation paths.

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

Mount `tool-skill` alongside `@game-agent/agent`, `@game-agent/tools`, `@game-agent/skill`, and `@game-agent/working-directory` so agents receive available skill summaries and can load full instructions on demand.

<a id="when-to-choose-it"></a>
### When to choose it

Choose `@game-agent/tool-skill` for standard model-facing skill loading and `/<name>` user gesture expansion. If an operator surface consumes `ctx.skills` directly without exposing a model tool, depend on `@game-agent/skill` alone.

<a id="minimal-configuration"></a>
### Minimal configuration

Mount in `game-agent.patch.yml`; configuration is validated in [`src/index.ts`](src/index.ts):

```yaml
- id: tool-skill
  name: '@game-agent/tool-skill'
  config:
    catalogDescriptionMaxLength: 500
    excludedSkills: []
```

| Field | Type | Default | Constraint / Notes |
|---|---|---|---|
| `catalogDescriptionMaxLength` | `number` | `500` | Integer `>= 3`; truncates normalized whitespace descriptions with `...` |
| `excludedSkills` | `string[]` | `[]` | Exact kebab-case skill names (`isSkillName`) hidden from catalog, `skill` tool, and `/<name>` |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

<a id="design-concept"></a>
### Design concept

In `src/index.ts`, `apply(ctx, config)` defines the `skill` tool using `defineTool` with strict `output.schema` (`{ name, provider, resourceBase?, content }`) and `renderSkillContent`. During `execute`, it resolves `ctx.workingDirectory.ensure(exec.agent, exec.signal)`, looks up summaries scoped to `exec.agent`, enforces `excludedSkills` and `isModelInvocable`, and loads bodies via `ctx.skills.get`. Registration order of the two `agent/pre-step` listeners ensures the catalog listener runs before user-gesture injection appends `<skill_content>` closest to the model's response. `catalogHistory` scans existing `skill-catalog` events and computes a SHA-256 `digestCatalogEntries` over `entries` and `incomplete`, suppressing emission when an initial catalog is empty and complete, and skipping duplicates when the visible surface digest already matches.

<a id="source-map"></a>
### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, `Config`, `SkillCatalogSource`, `skill` tool, catalog publisher, and `/<name>` gesture expander |
| [`locale/en.json`](locale/en.json) | English tool/UI labels |
| [`locale/zh.json`](locale/zh.json) | Simplified Chinese tool/UI labels |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/skill`](../skill/README.md) — `SkillRegistry` (`ctx.skills`), `renderSkillContent`, and `SkillError`.
- [`@game-agent/skill-filesystem`](../skill-filesystem/README.md) — supplies local Markdown skills read by `tool-skill`.
- [`@game-agent/working-directory`](../../session/working-directory/README.md) — resolves `cwd` passed to `ctx.skills.snapshot` and `ctx.skills.get`.
- [`@game-agent/tools`](../../core/tools/README.md) — scoped tool registration and restriction checking (`ctx.tools.get('skill', agent)`).

-----

<a id="model-experience"></a>
## Model Experience

<a id="model-experience-skill-tool"></a>
### `skill` tool, session catalog, and gesture injection

#### What the model sees

When visible (`ctx.tools.get('skill', agent) === skillTool`), the model sees the `skill` tool declaration (`name` string parameter), a `<system-reminder>` message framing `<available_skills>` summaries (`- \`name\`: description`), and either `<skill_content>` tool results or appended `skill-invocation` user instruction messages when a user includes `/<name>` in direct input.

#### Token effect

Only concise skill names and `catalogDescriptionMaxLength`-bounded summaries enter the catalog; full `SKILL.md` bodies load on demand via `skill` tool calls or explicit `/<name>` user gestures. An empty complete catalog injects no catalog message.

#### KV Cache effect

`catalogHistory` hashes catalog entries and completeness with SHA-256 and suppresses re-emitting matching visible catalogs across turns, keeping the prompt prefix cache-stable until skill availability or completeness actually changes.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts):

- `catalogDescriptionMaxLength` must be an integer `>= 3`, and every entry in `excludedSkills` must pass `isSkillName`; invalid values throw at plugin load.
- If the `skill` tool is masked or shadowed for an agent (`ctx.tools.get('skill', agent) !== skillTool`), the session catalog is omitted or stripped from that step's messages.
- `/<name>` skill gesture matching (`SKILL_GESTURE`) only inspects text blocks of `source.kind === 'user'` messages and leaves unknown or `userInvocable: false` tokens as plain user prose.
- Both tool execution and `agent/pre-step` listeners call `ctx.workingDirectory.ensure`, so agents without a valid working directory cannot resolve cwd-scoped skills.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
