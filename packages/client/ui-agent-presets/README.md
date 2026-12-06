---
description: "Web selector and settings page for configuring and choosing NPC presets before the first instruction."
kind: "package-reference"
---

# @game-agent/client-ui-agent-presets

English | [中文](README.zh.md)

## Summary

The **NPC presets** page in Web Settings defines reusable configurations for an individual NPC or an NPC type. Create, edit, copy, and delete managed presets, including their goals, persona, language, model, permissions, execution mode, and optional tool allow-list. Choose a preset next to the runtime environment on the NPC creation screen before sending the first instruction. Running NPCs retain their loaded preset revision.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

<a id="use-this-package"></a>
## Use this package

Open **Settings → NPC presets** to see built-in and custom presets in separate, single-column lists. Each unboxed row keeps its description, default status, actions, and tool disclosure together. The default is marked with a check and text instead of a filled badge. Use **Create NPC preset** at the bottom. The dedicated authoring view groups basic information and behavior, with model, permission, and tool choices under a disclosure. Cancel returns to the roster without saving; a failed save keeps the draft. Save the definition, then choose it on the NPC creation screen or select **Set as default**. The Web bundle supplies both standard and PTC execution modes.

Use a managed NPC row's **Manage** menu to edit, copy, or delete it. Editing keeps the ID stable. Copy opens a populated draft with a distinct suggested ID and does not change the source or default. Saved model, permission, and tool selections are retained even when Host catalogs are unavailable. A changed settings revision blocks saving until the editor is reopened. Deletion requires confirmation; when deleting the current default, the confirmation identifies the available preset selected as its replacement. Existing NPCs and conversation history are not deleted.

Select **View available tools** on a preset to read its scoped capabilities from the Host. The list can be filtered, retries failed reads, and refreshes on each opening; an explicit empty allow-list shows no tools. Runtime permissions and step-time activation conditions still apply.

```yaml
- id: ui-agent-presets
  name: '@game-agent/client-ui-agent-presets'
```

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals</summary>

The [browser entry](src/client/index.ts) uses `agentPresets/list`, `agentPresets/tools`, `agentPresets/availableTools`, and the model and permission catalogs. The [authoring form](src/client/NpcPresetForm.tsx) creates or updates a definition in `agent-presets.npcPresets` using the revision captured when it opens. Its scrollport reserves space for the complete focus ring without shifting the text column. Form controls share the regular-control radius, 36px minimum height, and 14px/22px text style; labels retain the 13px/20px auxiliary hierarchy. Deletion replaces the NPC directory instead of resetting a nested key to its inherited value; a replacement default is committed in the same mutation. The [creation picker](src/client/AgentPresetPicker.tsx) uses the same Host roster and gives the selected preset ID to the existing draft navigation. It composes `PickerTrigger` and `Menu` from [UI primitives](../ui-primitives/README.md#component-catalog), matching the environment selector. Loading and pending selection lock the trigger; unavailable options remain disabled, failed roster loading offers retry, and rejected selection retains the recorded preset with an inline error.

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
- Editing and deletion apply to NPC definitions in `agent-presets.npcPresets`. Plugin-owned NPC definitions can be copied into that directory; their source declarations and built-in execution modes remain read-only.
- The current default cannot be deleted unless another available preset can replace it.
- Running NPCs retain their loaded revision for the current Host lifetime. Restoring sessions after a restart depends on the preset definitions available then.
- Game account assignment and deployment belong to the game runtime and operator workflow.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers</summary>

None.

</details>
