---
description: "Multi-agent fleet profiles, immutable behavior tree templates, FNV-1a staged rollouts, operator takeover leases, audit logging, and atomic JSON storage."
kind: "package-library"
---

# @game-agent/fleet

English | [中文](README.zh.md)

## Summary

`@game-agent/fleet` manages pools of agent profiles, immutable behavior tree template versions, staged rollouts, takeover leases, and spending limits inside `game-agent.fleet/v1` JSON files. `apps/cli` (`game-agent fleet`) and fleet orchestration scripts construct a `Fleet` with injected `Clock` and `IdSource` ports and persist changes via `loadFleetDocument` and `saveFleetDocument`. Every mutating command appends an operator-attributed audit entry before saving atomically. Because it contains no process locking or game-specific actions, one operator process must own each fleet file at a time.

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

Use `@game-agent/fleet` to manage multi-agent populations, publish validated tree versions, compute staged template rollouts (`effectiveTreeVersion`), or coordinate human operator takeovers outside the kernel plugin runtime. It is a plain TypeScript library with no kernel service entry; per-agent execution lives in `@game-agent/agent-runtime` and `@game-agent/behavior-tree`.

### Entry point

Load a `FleetDocument` with `loadFleetDocument`, instantiate `Fleet(document, clock, ids)`, invoke operator methods, and persist the updated document with `saveFleetDocument`. See [`src/index.ts`](src/index.ts) for all exported types and commands.

```ts
import { Fleet, loadFleetDocument, saveFleetDocument } from '@game-agent/fleet'
import { SystemClock, SequentialIds } from '@game-agent/ports'

const document = await loadFleetDocument('fleet.json')
const fleet = new Fleet(document, new SystemClock(), new SequentialIds())
fleet.publishTemplate(treeDefinition, 'ops-alice')
fleet.setRollout('simulated-farm', { kind: 'staged', targetVersion: 2, percent: 25 }, 'ops-alice')
await saveFleetDocument('fleet.json', fleet.document)
```

A missing file passed to `loadFleetDocument` returns `emptyFleet()`, while a file whose `format` field is not `'game-agent.fleet/v1'` throws `GameAgentError('INVALID_FLEET_FILE')`. Mutating commands validate lifecycle transitions and template versions, throwing `INVALID_COUNT`, `UNKNOWN_TEMPLATE`, `UNKNOWN_AGENT`, `INVALID_LIFECYCLE`, `INVALID_LIMIT`, `INVALID_TREE`, `VERSION_EXISTS`, or `INVALID_ROLLOUT` before mutating state.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`model.ts` defines the plain-JSON `FleetDocument` (`format: 'game-agent.fleet/v1'`) containing `agents`, `templates`, `rollouts`, and `audit`. `Fleet` separates domain mutations from file I/O: every mutating command (`create`, `release`, `setActive`, `beginTakeover`, `endTakeover`, `adjustSpending`, `publishTemplate`, `setRollout`) stamps timestamps with the injected `Clock`, allocates IDs with `IdSource`, and appends an `AuditEntry`. `publishTemplate` runs `validateTreeDefinition` before storing an immutable `TreeTemplateRecord`. `effectiveTreeVersion` uses `rolloutBucket(agentId)` (32-bit FNV-1a modulo `100`) so staged percentage rollouts select a deterministic subset of agents across processes without updating every profile record. `storage.ts` writes files atomically with `writeFileAtomic` (`0o600` file mode, `0o700` directory mode).

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel re-exporting `fleet.ts`, `model.ts`, and `storage.ts` |
| [`src/model.ts`](src/model.ts) | `FLEET_FORMAT`, `AgentProfile`, `TreeTemplateRecord`, `RolloutPolicy`, `AuditEntry`, `FleetDocument`, `emptyFleet` |
| [`src/fleet.ts`](src/fleet.ts) | `Fleet` operator command class, lifecycle guards, `rolloutBucket` FNV-1a hash, and audit trail |
| [`src/storage.ts`](src/storage.ts) | `loadFleetDocument` format check and `saveFleetDocument` atomic persistence (`0o600`/`0o700`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/fleet/`](../README.md) — group index and scope boundary.
- [Fleet Subsystem](../../../docs/subsystems/fleet.md) — subsystem guarantees and CLI mapping.
- [`@game-agent/behavior-tree`](../../behavior/behavior-tree/README.md) — `validateTreeDefinition` and `game-agent.tree/v1` templates published into a fleet.
- [`apps/cli`](../../../apps/cli/README.md) — `game-agent fleet` CLI commands built on this library.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/behavior-tree` and downstream agent runtimes that adopt `AgentProfile.tree` versions and `Persona` parameters (`risk`, `language`, `messagesPerDay`, `goals`), without directly formatting LLM prompts or tool definitions itself.

#### KV Cache effect

This package has no direct KV Cache impact; rolling out a new `TreeTemplateRecord` version changes which `decision` nodes a targeted subset of agents executes on future runs.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints center on concurrency, mutation boundaries, and credential isolation.

- **No cross-process file locking**: `storage.ts` writes atomically per save but uses no advisory lock; concurrent operator processes writing the same fleet file can overwrite each other's updates.
- **In-memory audit growth**: Every mutating command appends to `FleetDocument.audit` inside the single JSON document without built-in compaction, rotation, or pruning.
- **No direct runtime signaling or credentials**: `Fleet` updates profile metadata (`status`, `takeover`, `spending`, `rollouts`) only; live agent processes must re-read the document or be notified by deployment controllers, and `AgentProfile.account` stores an opaque reference rather than secrets.
- **Staged rollout monotonic version gate**: `effectiveTreeVersion` upgrades an agent only when `policy.targetVersion > agent.tree.version`; rolling back to a lower version requires updating pinned profile versions or publishing a higher version number.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
