---
description: "Web selector and settings page for configuring and choosing NPC presets before the first instruction."
kind: "package-reference"
---

# @game-agent/client-ui-agent-presets

English | [中文](README.zh.md)

## Summary

The **NPC presets** page in Web Settings defines reusable configurations for an individual NPC or an NPC type. It offers editable goals, persona, language, model, permissions, execution mode, and an optional tool allow-list. Choose a preset next to the runtime environment on the NPC creation screen before sending the first instruction.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

<a id="use-this-package"></a>
## Use this package

Open **Settings → NPC presets → Create NPC preset**. Enter a stable ID, a name, and an objective. You can supply a game label, persona, and language, select a model and permission preset from the host, and limit the tools to a chosen set. Save the definition, then choose it on the NPC creation screen or select **Set as default**. The Web bundle supplies both standard and PTC execution modes.

```yaml
- id: ui-agent-presets
  name: '@game-agent/client-ui-agent-presets'
```

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals</summary>

The [browser entry](src/client/index.ts) uses `agentPresets/list`, `agentPresets/tools`, and the model and permission catalogs. The [authoring form](src/client/NpcPresetForm.tsx) adds a definition to `agent-presets.npcPresets` using a revision-checked path write. The [creation picker](src/client/AgentPresetPicker.tsx) uses the same Host roster and gives the selected preset ID to the existing draft navigation. It composes `PickerTrigger` and `Menu` from [UI primitives](../ui-primitives/README.md#component-catalog), matching the environment selector. Loading and pending selection lock the trigger; unavailable options remain disabled, failed roster loading offers retry, and rejected selection retains the recorded preset with an inline error.

</details>

<a id="further-exploration"></a>
## Further Exploration

- [Web bundle](../../bundle/web-app/README.md) — shipped browser and Host configuration.
- [Agent preset registry](../../preset/agent-preset-registry/README.md) — roster, session composition, and preset declarations.
- [Settings forms](../ui-settings/README.md) — browser settings reads and revision-checked writes.

<a id="model-experience"></a>
## Model Experience

Indirectly, through the default tool composition selected for a new session.

#### KV Cache effect

The page stores a preference for future sessions. A running session retains its tool composition.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

The host profile owns the available presets and the writable default.

- Default changes require a writable settings entry named `agent-presets`.
- The visual form creates new definitions. The host profile configuration supports managing existing declarations.
- Game account assignment and deployment belong to the game runtime and operator workflow.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers</summary>

None.

</details>
