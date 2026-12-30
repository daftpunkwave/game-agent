---
description: "Headless single-agent game runtime library (@game-agent/agent-runtime): wires TransportAdapter, gateways, EventInbox, IntentLedger, TreeRunner, and DecisionEngine."
kind: "package-library"
---

# @game-agent/agent-runtime

English | [中文](README.zh.md)

## Summary

`@game-agent/agent-runtime` runs one headless game client against a live or simulated `TransportAdapter`. `AgentRuntime` manages the connection, filters observations, ticks the behavior tree, and tracks commands through settlement. Each NPC has its own `Agent` and `Session` in the standard `AgentLoop`. Rule branches run without model calls, and configured `decision` nodes request bounded proposals.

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

Drive `AgentRuntime` directly for simulations and tests, or use [`GameAgentHost`](../../boot/app/README.md) to schedule multiple NPCs in one process. Both paths apply the same visibility and quota policies.

### Entry point

Construct `AgentRuntime` with `AgentRuntimeOptions`, call `start()`, and advance via `step()` and `settle()`. See [`src/index.ts`](src/index.ts) and [`src/runtime.ts`](src/runtime.ts) for exact contracts.

```ts
import { AgentRuntime } from '@game-agent/agent-runtime'

const runtime = new AgentRuntime(options)
await runtime.start()
const step = await runtime.step()
await runtime.settle()
await runtime.stop()
```

`step()` returns `{ status: 'success' | 'failure' | 'running', wakeAt? }`, while `status()` returns an `AgentStatus` snapshot covering connection state, open intents, inbox counters, decision count, and accumulated token usage.

After `start()`, `runtime.agent` exposes the NPC's `Agent` and `runtime.agent.session` holds its turn history. `stop()` cancels pending decisions and releases the session. A standalone runtime also disposes its own `ProposalHost`. If you pass a shared host as the second constructor argument, dispose it after stopping all its runtimes.

### Share a plan while keeping observations private

Supply separate authenticated connections, visibility policies and trees in `options` and `reviewerOptions`. The game defines the action names, arguments, view and event in this example.

```ts
import { AgentRuntime, DecisionBudget, GoalBoard, InMemoryCheckpointStore } from '@game-agent/agent-runtime'

const goals = new GoalBoard(
  [{ agentId: 'a', role: 'sender' }, { agentId: 'b', role: 'reviewer' }],
  [
    { id: 'send', title: 'Send one item', owner: 'a', actorRef: 'ref-7', horizon: 'short',
      steps: [{ action: 'submit', args: { recipient: 'ref-7', count: 1 } }] },
    { id: 'check', title: 'Verify receipt', owner: 'b', horizon: 'medium',
      dependsOn: ['send'], steps: [{ action: 'verify', args: {} }] },
  ],
)
const checkpoint = new InMemoryCheckpointStore()
const realm = new DecisionBudget({ maxConcurrent: 4 })
const sender = new AgentRuntime({
  ...options, agentId: 'a', goals, checkpoint, budgets: [realm],
  decisionBudget: { dailyCalls: 50, minIntervalMs: 1_000 },
  world: { fields: [
    { view: 'unit', field: 'powered', ttlMs: 5_000, invalidateOn: ['offline'], rememberMs: 20_000 },
  ] },
})
const reviewer = new AgentRuntime({ ...reviewerOptions, agentId: 'b', goals, checkpoint, budgets: [realm] })
```

Start both clients and tick them independently. The board exposes a member's own assignments, ordered by `profile.goals` weights. Read `plan` or `goal.<id>.state`, `.progress`, `.weight` and `.next` on the blackboard. The game supplies a dependency graph and exact steps. For any action name governed by the board, the owner and arguments must match a ready step. Ungoverned actions still use the ordinary gateway checks.

Only confirmed successes advance a goal. A pending or uncertain delivery blocks another attempt. After `send` completes, the board wakes the reviewer and `check` becomes ready. Use one board within a process. Each member saves its own progress, so load all participating members before relying on cross-member readiness.

### Distinguish current facts from memory

Read `runtime.knowledge.inspect('unit', 'powered')`. A known fact includes its value, origin and observation time. A missing, removed, expired or invalidated fact becomes unknown. A previous value is available only for fields with `rememberMs`, within the time window and the `historyLimit` entry cap (default 32). Use a common time base for snapshot timestamps, events and the runtime clock. The gateway rechecks live facts immediately before sending.

Use `visibility.events[kind].exposeSpeakerRef` only for game-issued public identities. The same reference survives a name change. A host rule can call `runtime.social.setTrust` for a known reference or add a time-limited report or inference through `runtime.social.remember`. Each collection keeps up to `socialCapacity` entries (default 128). A decision sees up to 16 recent entries from each. Reports stay separate from the observation.

### Bound calls and recover after interruption

`decisionBudget` belongs to this NPC. Reuse `DecisionBudget` instances via `budgets` for a game, realm or subtree. All applicable limits must allow the attempt. Waiting, failures and interruptions still count. Daily tokens and estimated cost use reported input and output, checked before the next request. An admitted call may cross a threshold. Metered budgets default to one concurrent request and pause on missing usage until the next UTC day. A selector can then fall back to a rule.

`retainedTurns` limits closed turns in a new memory-only session. By default the session retains its complete log. This setting leaves the ledger, social evidence and action feedback independent of the retained transcript.

The in-memory store survives replacement within a process. For process recovery inject a single-writer `CheckpointStore` or use the [CLI file option](../../../apps/cli/README.md). Store checkpoints as private account data. They contain arguments, ledger outcomes, deterministic tree progress, and local blackboard values. The runtime writes before dispatch and saves the receipt separately. If the process dies between those writes, recovery treats delivery as uncertain even when the transport never received the command.

Load the same agent, transport, visibility rules, accounting units, goal definitions, and tree identity. A restored NPC refreshes current observations and resumes deterministic tree progress when the saved tree id, version, and definition signature match. In-flight action and model handles are process-local, so open intents remain protected by the ledger and are not blindly resent. If the tree identity changed, only deterministic tree progress is discarded and the ledger, inbox, world evidence, quotas, goals, and relationships still restore. Checkpoints retain the inbox, adapter cursor when supported, outstanding intents, local quotas and decision usage, action evidence, opted-in history, relationships and assigned progress. Shared budget instances and in-flight model turns are process-local. `save()` forces a write. Idle steps skip an unchanged image.

### Interrupt and resume tasks

Use [`priority` and `task`](../../behavior/behavior-tree/README.md) to share a limited number of execution slots. Admission reads the blackboard before any selected task runs. A refreshed observation removes mirrored fields that disappeared from the snapshot. Keep local variables outside the `<view>.<field>` keys. The tick trace reports `task.started`, `task.suspended`, `task.resumed`, `task.success`, and `task.failure` with the task path and priority.

Each leaf owns its cancellation signal. An interrupted model call or unsent action can restart on resume. The gateway releases reservations before new work starts. Once any command in a decision has reached the transport, the runtime keeps its original handle and reports unsent proposals as `CANCELLED`. The task resumes by reading the existing results. Concurrent tasks share one serial model session. Deterministic task progress survives a checkpoint when the tree identity matches. Process-local handles do not cross a restart, and their open intents remain ledger-protected until a settlement or reconciliation result arrives.

### Track action results

`runtime.recentActions` returns a detached snapshot of recent rule actions and model proposals, including refusals. Each intent appears once with its latest state, ordered by update time from oldest to newest. Set `recentActionLimit` to a nonnegative integer (default `16`). A value of `0` hides this history while the runtime continues tracking pending commands.

For model proposals, `origin` links the session turn and call to the resulting `intentId` when one is recorded. Configure [result visibility](../../protocol/gateway/README.md) with `VisibilityPolicy.actionResults` for receipts and status queries, and `VisibilityPolicy.events` for settlement events. By default, feedback omits raw result fields, rejection messages, and transport diagnostics.

A `decision` node stays `running` while any command is `accepted` or an overdue command can be queried. Once the wait ends, at least one command must have `succeeded` for the batch to succeed. Its output includes the success count and filtered `results`. If the transport lacks `queryCommand`, an overdue command counts as unsuccessful. The ledger still accepts a matching late event and updates feedback without reopening the finished node.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how `AgentRuntime` orchestrates gateways, trees, and decisions; usage is covered in [Use this package](#use-this-package).

### Design concept

`AgentRuntime` owns an `IntentLedger` (defaulting `graceMs` to `30_000`, `graceRatio` to `0.2`, `defaultSettleMs` to `600_000`), an `EventInbox` (default `capacity: 1_000`, `dedupeWindow: 5_000`), an `IngressGateway`, an `EgressGateway`, and a `TreeRunner`. On `start()`, it connects the transport, loads the action catalog into `EgressGateway`, subscribes to raw events (waking listeners on stored inbox entries), and refreshes the first cropped `Observation`. Each `step()` polls the transport if `transport.poll` is defined, reconciles overdue intents via `transport.queryCommand`, optionally refreshes `Observation` and mirrors `<view>.<field>` onto `runner.blackboard`, and ticks the tree. Action and decision handles execute asynchronously in `inflight` while `TreeRunner` polls `handleStatus()`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel re-exporting `AgentRuntime`, `AgentRuntimeOptions`, `StepResult`, and `AgentStatus` |
| [`src/runtime.ts`](src/runtime.ts) | `AgentRuntime` lifecycle (`start`, `step`, `settle`, `stop`, `replaceTree`, `status`) and `TreeHost` bridge |
| [`src/action-feedback.ts`](src/action-feedback.ts) | Keeps pending actions linked to their handles even after they leave the recent history |
| [`src/world.ts`](src/world.ts) | Expiration, invalidation, history and blackboard mirrors |
| [`src/social.ts`](src/social.ts) | Stable identities, trust, reports and inferences |
| [`src/goals.ts`](src/goals.ts) | Assigned steps, dependency checks and fulfillment |
| [`src/budget.ts`](src/budget.ts) | Model admission and cost tracking |
| [`src/checkpoint.ts`](src/checkpoint.ts) | Recovery format and in-memory store |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/core/`](../README.md) — group overview of runtime and loop packages.
- [Core Subsystem](../../../docs/subsystems/core.md) — architecture of `AgentRuntime.step` and cooperating packages.
- [`@game-agent/agent-loop`](../agent-loop/README.md) — per-NPC sessions and proposal turns.
- [`@game-agent/decision`](../decision/README.md) — game prompts and validation for `decision` leaves.
- [`@game-agent/gateway`](../../protocol/gateway/README.md) — single ingress/egress gateways enforcing visibility and quotas.
- [`@game-agent/behavior-tree`](../../behavior/behavior-tree/README.md) — `TreeRunner` and `TreeHost` contracts driven by `AgentRuntime`.

-----

<a id="model-experience"></a>
## Model Experience

Each decision receives the current cropped `Observation`, up to `recentEventLimit` events from `EventInbox` (default `20`), `recentActions`, and the semantics and availability of the node's allowed actions from `EgressGateway.actions()`. The NPC session records each turn. The provider receives only the current request.

#### KV Cache effect

None directly; `AgentRuntime` delegates prompt assembly and tool ordering to `DecisionEngine` and `EgressGateway`, keeping its own blackboard and handle state outside model context.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints enforce cognition isolation and fail-closed command safety:

- **No direct Node I/O**: `pnpm check:boundaries` forbids filesystem, network, or subprocess imports inside `@game-agent/agent-runtime`; all I/O enters through injected ports.
- **Uncertain sends** remain `in-doubt` in `IntentLedger` when `transport.send` throws. They do not count as successes and the runtime never retries them automatically.
- **Decision leaves require an injected `DecisionEngine`**: If `options.decision` is omitted, any `decision` behavior-tree leaf fails immediately.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
