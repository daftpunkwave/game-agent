---
description: "Bounded AI decision engine library (@game-agent/decision): assembles cache-friendly prompts, invokes ModelAdapter once per decision, and validates proposals against JSON schemas."
kind: "package-library"
---

# @game-agent/decision

English | [中文](README.zh.md)

## Summary

`@game-agent/decision` prepares bounded decisions for behavior trees and validates the resulting proposals. `DecisionEngine` builds a stable prompt, adapts `ModelAdapter` to the standard agent loop, and checks tool names, arguments, and `maxProposals`. `AgentRuntime` sends validated commands through the game gateway.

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

Use `@game-agent/decision` whenever equipping an `AgentRuntime` with bounded AI decision leaves or implementing/testing a `ModelAdapter` without vendor SDK coupling. It is a pure cognition library with no kernel plugin interface.

### Entry point

Instantiate `DecisionEngine` with a `ModelAdapter` (such as `ScriptedModelAdapter`) and stable `gameRules`. Pass it to `AgentRuntime` to reuse the NPC's session across decisions. A standalone call to `decide(request, signal)` opens a temporary session for one turn and releases it afterward. See [`src/index.ts`](src/index.ts), [`src/engine.ts`](src/engine.ts), and [`src/model.ts`](src/model.ts) for full types.

```ts
import { DecisionEngine, ScriptedModelAdapter } from '@game-agent/decision'

const model = new ScriptedModelAdapter(() => ({ text: 'Wait this tick.', toolCalls: [], malformedCalls: [] }))
const engine = new DecisionEngine({ model, gameRules: 'Play conservatively.' })
const result = await engine.decide(request)
```

`decide()` keeps its standalone result shapes of `{ kind: 'proposed', proposals, rejected, rationale, usage? }`, `{ kind: 'abstained', rejected, rationale, usage? }`, or `{ kind: 'failed', reason }`. With an existing session, `decideIn()` also attaches `origin` to each proposal and rejection, and `code` to rejections. The origin contains the session turn and the one-based call index, so repeated calls to the same action stay distinguishable.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how `DecisionEngine` constructs requests and validates model proposals; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`DecisionEngine.buildRequest()` keeps `BASE_RULES` and `gameRules` in the system prefix, sorts tools by name, and puts dynamic game state in the user message. `decideIn(session, request, signal)` checks that the session belongs to `request.agentId` and submits one turn through [`ProposalSession`](../agent-loop/README.md). The timeout covers time queued in that session and the model call. The engine checks each proposed call against the offered `ActionSpec` and `maxProposals`, recording invalid calls and rejection reasons in `rejected`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Barrel re-exporting `DecisionEngine`, `BASE_RULES`, `ModelAdapter`, and `ScriptedModelAdapter` |
| [`src/engine.ts`](src/engine.ts) | `DecisionEngine`, `DecisionRequest`, `DecisionResult`, `Proposal`, and `RejectedProposal` |
| [`src/model.ts`](src/model.ts) | `ModelAdapter` port, `ModelRequest`, `ModelResponse`, `ModelUsage`, and `ScriptedModelAdapter` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/core/`](../README.md) — group overview of runtime and loop packages.
- [Decision Subsystem](../../../docs/subsystems/decision.md) — design contracts and shipped `ModelAdapter` implementations.
- [`@game-agent/agent-runtime`](../agent-runtime/README.md) — consumer that invokes `DecisionEngine` and routes approved proposals through `EgressGateway`.
- [`@game-agent/model-openai-compatible`](../../llm/model-openai-compatible/README.md) — production OpenAI-compatible `ModelAdapter` implementation.

-----

<a id="model-experience"></a>
## Model Experience

### `DecisionEngine.buildRequest`

#### What the model sees

`ModelRequest` contains `BASE_RULES` and `gameRules` in `system`, sorted `ModelToolSpec[]` schemas, and a `user` message with the goal, optional persona, cropped `Observation.views`, recent events, isolated player messages, and `maxProposals`. The action section describes the offered tools, their estimated effects, and current availability. The optional `recentActions` input carries filtered `ActionFeedback` as untrusted data. Only `succeeded` confirms success. A settlement event's `settledIntentId` links it to the corresponding action.

#### Token effect

Each decision requests one turn. `maxOutputTokens` defaults to `1024`. The runtime limits input using `VisibilityPolicy`, `recentEventLimit`, and `recentActionLimit`. Standalone callers supply their own cropped and bounded inputs.

#### KV Cache effect

`BASE_RULES` + `gameRules` in `system` and `compareCodeUnits`-sorted `tools` remain invariant across ticks for a given node toolset, maximizing provider prompt-prefix KV Cache hits while keeping volatile observations in `user`.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the bounded single-shot decision contract:

- **Single model call per decision**: `DecisionEngine.decide` never runs a multi-turn tool-result loop inside a tick; follow-up steps occur in subsequent `AgentRuntime.step()` ticks.
- **No direct Node I/O or execution**: `DecisionEngine` only validates proposals and never executes commands or imports vendor SDKs; approved proposals still pass `EgressGateway`.
- **Sequential `maxProposals` cutoff**: Valid proposals beyond `request.maxProposals` are rejected in response order rather than ranked.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
