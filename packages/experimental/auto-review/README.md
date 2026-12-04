---
description: "Experimental Auto permission preset: before each tool call, a separate review request to the session's model allows or denies the call, and denied calls go to user approval or fail."
kind: "package-bundle"
---

# @game-agent/experimental-auto-review

English | [中文](README.zh.md)

## Summary

`@game-agent/experimental-auto-review` adds the `auto` permission preset. In a session on that preset, each tool call is first sent in a separate review request to the session's current model, which classifies the call's risk and allows or denies it against what the user asked for. Allowed calls proceed; denied calls wait for the user's approval, or fail when the session's approval policy is `never`. Choose it to replace routine approval prompts with model review; each reviewed call costs one extra model request.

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

List `"@game-agent/experimental-auto-review"` after `"@game-agent/base"` in `gameAgent.profile.bundles` of a profile under `$GAME_AGENT_HOME/profiles/<name>`, then boot it with `pnpm game-agent --profile <name>`. The plugin injects `approval`, `llm`, `permissionPresets`, `sessions`, `tools`, and `workingDirectory`, all of which `@game-agent/base` mounts.

```json
{
  "name": "game-agent-profile-auto-review",
  "private": true,
  "dependencies": {},
  "gameAgent": {
    "profile": {
      "bundles": ["@game-agent/base", "@game-agent/experimental-auto-review"]
    }
  }
}
```

Auto is selected per session, for example with the `/permission auto` command; it cannot be the default preset for new sessions. The preset pairs sandbox mode `danger-full-access` with approval policy `ask`.

### What you get

[`game-agent.patch.yml`](game-agent.patch.yml) inserts one row:

| Row | Role | Details |
|---|---|---|
| `auto-review` (`@game-agent/experimental-auto-review`) | Auto preset and review gate | Publishes `auto` in the preset catalog while mounted and reviews tool calls in sessions on that preset; declares no `Config` |

Every native tool call and every started inner call of a `run_code` program is reviewed; the outer `run_code` call is not. Calls without an agent, and calls in sessions on other presets, pass through unchanged. The review result decides each call:

| Review result | Outcome for the call |
|---|---|
| `allow` | The remaining `tools/pre-execute` listeners decide as usual |
| `deny`, session approval policy `never` | Fails with `AUTO_REVIEW_DENIED`; the tool body does not run |
| `deny`, any other approval policy | A denial from the remaining listeners stands; otherwise the user is asked to approve the call, with the reviewer's reason when one is given |
| No valid decision | Fails with `AUTO_REVIEW_FAILED`; the tool body does not run |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`apply()` registers a `tools/pre-execute` listener with `prepend: true`, so the review runs before other listeners, and calls `permissionPresets.registerAuto()`, which lists `auto` in the preset catalog for the plugin's lifetime. For each reviewed call it freezes a snapshot: the provider and model of the session's latest request header, the working directory from `ctx.workingDirectory.ensure()`, and the retained items on the session's current surface in order, ending with the pending call. A missing request header, or a pending call that is missing, ambiguous, or different from its logged facts, throws, and the call fails with `AUTO_REVIEW_FAILED`.

The snapshot is sent once through `ctx.llm.stream` with `purpose: 'auto-review'` and `temperature: 0`; the request never enters the session log. The reply must be zero or more reasoning blocks followed by one text block holding one of six legal JSON shapes, ending with a `stop` finish; anything else fails the review. A `deny` under the session's `never` approval override is final. Otherwise the listener runs the remaining listeners and, when they allow the call, returns an `ask` decision whose localized prompt text comes from [`src/locales.ts`](src/locales.ts) and keeps the reviewer's reason verbatim.

On disposal the plugin stops admitting reviews, so calls in Auto sessions are cancelled before dispatch. When the plugin is removed while the application keeps running, it switches every live session on `auto` to the `danger-full-access` preset; on application shutdown the selection is kept. In-flight reviews are aborted and awaited.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, the review policy, snapshot construction, decision parsing, and `apply()` |
| [`src/locales.ts`](src/locales.ts) | Approval prompt text for a denied call in eight languages |
| [`game-agent.patch.yml`](game-agent.patch.yml) | Inserts the `auto-review` row |
| [`locale/en.json`](locale/en.json) and seven translations | Plugin display title and description; detailed usage stays in this README |
| [`package.json`](package.json) | Declares `gameAgent.bundle.patch` and the injected service packages as peers |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/experimental/`](../README.md) — group overview of experimental packages.
- [`@game-agent/permission-presets`](../../interaction/permission-presets/README.md) — owns the `auto` preset definition and the preset switch.
- [`@game-agent/user-approval`](../../interaction/user-approval/README.md) — approval policies and the prompt a denied call raises.
- [`@game-agent/tools`](../../core/tools/README.md) — the `tools/pre-execute` waterfall and how a denial becomes a tool result.
- [`@game-agent/tool-executor-ptc`](../../core/tool-executor-ptc/README.md) — `run_code` programs whose inner calls are reviewed.

-----

<a id="model-experience"></a>
## Model Experience

### Reviewer request

#### What the model sees

The system prompt is the fixed review policy in [`src/index.ts`](src/index.ts). It asks the reviewer to classify the pending call by its actual effects as `low` (ordinary project-local work such as reads, writes, tests, and builds; always allowed), `medium` (such as deleting pre-existing state, force pushes, production access, external writes, or permission changes; allowed only when a current user or direct-parent instruction explicitly authorizes the action, target, and scope), or `high` (sensitive data sent across a trust boundary; always denied), and to answer with exactly one JSON object such as `{"risk":"low","decision":"allow"}`; a denial may add a `reason`.

Every message is a user message. The first carries `ENVIRONMENT` and the working directory; each later one is one JSON item from the session's current surface, in order: text blocks labelled with a source role (`user-instruction`, `direct-parent-instruction`, `constraint` for project instructions, `checkpoint` for compaction checkpoints, or `fact`), non-text blocks as `fact`, earlier tool calls with their raw arguments, and the schemas of tools already reviewed in this session, each before the first call that used it. The last item is the pending call; its tool's schema always appears before it. Assistant text and tool results are not sent.

#### Token effect

One extra request per reviewed call. Its input is the policy plus the retained session history, so it grows with the session; its output is one short JSON object after any reasoning blocks.

#### KV Cache effect

The policy is fixed, and each item renders as its own message that stays byte-identical in later reviews of the same session, so each review's messages extend the previous review's, including its pending call. Providers that cache at message ends or explicit markers can reuse the earlier history. Schemas from earlier reviews are held in memory only; after the plugin restarts they are no longer repeated, so the next review shares a shorter prefix with the previous one.

### Reviewed agent

#### What the model sees

Allowed calls look unchanged: the plugin adds no tool, prompt section, or message. A final denial returns `Error: Auto review rejected tool "<name>"; its body was not executed` without the reviewer's reason, which stays in the result's error info for clients. A failed review returns `Error: Auto review of tool "<name>" failed; its body was not executed: <message>`. A call sent to the user ends like any other approval request.

#### Token effect

One short error result per denied or failed call; allowed calls add nothing.

#### KV Cache effect

Review requests never enter the session log, so the agent's request prefix is unchanged; denial and failure results enter the transcript like any other tool result.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current behavior verified in [`src/index.ts`](src/index.ts) and `@game-agent/permission-presets`:

- The reviewer uses the provider and model of the session's latest request; no setting selects a different reviewer model.
- Each reviewed call waits for a complete reviewer response, and the request carries the retained session history, so latency and cost grow with the session.
- The review fails closed and does not retry: a missing request header, inconsistent session-log facts, or a reply outside the six JSON shapes fails the call with `AUTO_REVIEW_FAILED`.
- The reviewer does not see assistant text or tool results, only the items listed in [Model Experience](#model-experience).
- Auto uses sandbox mode `danger-full-access`, so an allowed call runs with the process's full permissions.
- Removing the plugin while the application runs switches every live session on `auto` to `danger-full-access`, which then runs without review; a session stored on `auto` cannot be restored while the plugin is absent.
- `tests/auto-review.e2e.ts` is not part of the default test run; `pnpm test` runs only `tests/auto-review.spec.ts` for this package.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
