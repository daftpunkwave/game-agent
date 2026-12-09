---
description: "One-shot direct Agent runner bundle over @game-agent/base with CLI parsing (./startup), Session adoption, and bounded --json event streaming."
kind: "package-bundle"
---

# @game-agent/headless

English | [中文](README.zh.md)

## Summary

`@game-agent/headless` layers one-shot CLI task execution directly over `@game-agent/base` with no HTTP server, Web UI, or interactive credential store. The shipped `headless` profile template in `@game-agent/app-boot` composes `@game-agent/base` followed by `@game-agent/headless`. Run `game-agent --profile headless "<task>"` (or pipe `stdin`) to drive one `Agent` turn interval to quiescence, stream reasoning to `stderr`, and print either the final answer or bounded NDJSON run events (`--json`). Resuming a session via `--session-id` requires matching `cwd` and excludes preset-managed or subagent sessions.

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

Select `"@game-agent/headless"` after `"@game-agent/base"` in `gameAgent.profile.bundles`, or boot the shipped `headless` profile directly with `game-agent`:

```json
{
  "name": "game-agent-profile-headless",
  "private": true,
  "dependencies": {},
  "gameAgent": {
    "profile": {
      "bundles": ["@game-agent/base", "@game-agent/headless"]
    }
  }
}
```

```sh
pnpm game-agent --profile headless "run the tests"
echo "summarize changes" | pnpm game-agent --profile headless
pnpm game-agent --profile headless --json "inspect package.json"
pnpm game-agent --profile headless --session-id session-123 --permission-mode workspace-write --add-dir /repo/.git "commit"
```

### What you get

[`game-agent.patch.yml`](game-agent.patch.yml) layers five adjustments over `@game-agent/base` (`startup` parses CLI flags after `--profile headless`, and the runner plugin executes the task):

| Patch target / plugin | Role | Details |
|---|---|---|
| `system-prompt` (override) | Sets coding persona | Sets `personaPrefix` to `"You are a coding agent powered by the {{model}} model."` |
| `headless-startup` (`@game-agent/headless/startup`) | Parses inner CLI flags | Injects `cmdlineArgs`; parses `[task...]` (`-` reads `stdin`), `--json`, `--session-id <id>`, `--permission-mode <preset>`, `--approval-policy <policy>`, repeatable `--add-dir <path>`, and `--help`; provides `ctx.headlessStartup` |
| `headless-runner` (`@game-agent/headless`) | Executes one turn interval | Injects `headlessStartup`, `agentDefaultModel`, `agents`, `sessions` (reads `ctx.get('appExit')`); creates or adopts one `Agent`, waits for subagents, flushes `Session`, and exits `0` on `completed` or `1` otherwise |
| `sandbox-policy` (override) | Grants CLI `--add-dir` roots | Preserves `GAME_AGENT_PERMISSION_MODE ?? 'workspace-write'` and `process.cwd()`, adding `additionalWritableRoots: !!js ctx.headlessStartup.additionalWritableRoots` |
| `hmr`, `credentials`, `authorization` (disabled) | Keeps runs one-shot | Sets `disabled: true` so one-shot runs rely on launch-time env vars instead of HMR or interactive credential stores |

`headless-runner` also accepts `Config` fields `task`, `sessionId`, `json`, `permissionMode`, and `approvalPolicy` (when set directly in a patch, CLI flags from `ctx.headlessStartup` take precedence for `permissionMode` and `approvalPolicy`).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

[`src/startup.ts`](src/startup.ts) parses inner arguments with Commander (`parseCmdline`) and provides `HEADLESS_STARTUP_SERVICE` (`ctx.headlessStartup`), emitting a `type: 'error'` JSON line before exiting when `--json` is active and CLI parsing fails. [`src/index.ts`](src/index.ts) awaits `ctx.get('loader')?.await()` so all sibling tools are mounted before creating or resuming an `Agent`, enforces permission/approval/`--add-dir` prerequisites, submits the prompt via `agent.followup`, loops `agent.whenIdle()` plus `subagents?.waitForTreeWork(agent)`, flushes `sessions.flush(agent.session)`, and derives the terminal answer from durable `session` events. [`src/json-stream.ts`](src/json-stream.ts) projects committed turn and step status, assistant messages, tool calls and results, and approval audit events as bounded NDJSON (`MAX_STRING_BYTES = 8 * 1024`, `MAX_EVENT_BYTES = 32 * 1024`, `MAX_DEPTH = 64`) through [`@game-agent/session-run-events`](../../session/session-run-events/README.md), the vocabulary remote clients share, and keeps the opening `session` event and the terminal `final` event, which stays lossless. See the [run-event JSON reference](../../../docs/subsystems/run-events.md) for the fields.

### Source map

| File | Role |
|---|---|
| [`game-agent.patch.yml`](game-agent.patch.yml) | Profile patch layering `headless-startup`, `headless-runner`, `system-prompt`, `sandbox-policy`, and disables |
| [`package.json`](package.json) | Declares `gameAgent.bundle.patch` and exports `.` and `./startup` |
| [`src/index.ts`](src/index.ts) | `headless-runner` plugin (`Config`, `resolveAgent`, `streamReasoning`, `apply`) |
| [`src/startup.ts`](src/startup.ts) | `headless-startup` plugin parsing CLI flags and providing `ctx.headlessStartup` |
| [`src/json-stream.ts`](src/json-stream.ts) | `projectJsonRun` subscription over `@game-agent/session-run-events`, re-exporting `boundJsonLine` |
| [`src/runner-internals.ts`](src/runner-internals.ts) | Internal `stdout`, `stderr`, and `readStdin` test substitution seam |
| [`src/startup-internals.ts`](src/startup-internals.ts) | Internal `stdinIsTty` and `stdout` test substitution seam |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/bundle/`](../README.md) — group overview of profile composition bundles.
- [`@game-agent/base`](../base/README.md) — underlying 80-row core bundle required beneath `@game-agent/headless`.
- [`@game-agent/app-boot`](../../boot/app-boot/README.md) — `PROFILE_TEMPLATES.headless` definition and bundle resolution.
- [`apps/cli`](../../../apps/cli/README.md) — `--profile headless` launcher flags and startup diagnostics.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/base` plugins and this bundle's `system-prompt` override (`personaPrefix: "You are a coding agent powered by the {{model}} model."`), while forwarding the user's task text via `agent.followup` and draining child subagent results until quiescence.

#### KV Cache effect

This bundle keeps a fixed single-line `personaPrefix` across turns and disables `hmr`, `credentials`, and `authorization`; prefix caching and compaction behavior belong to `@game-agent/system-prompt`, `@game-agent/agent-loop`, and `@game-agent/compaction-basic`.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the one-shot, preset-free headless execution contract.

- **Requires `@game-agent/base` (or equivalent core rows)**: `@game-agent/headless` expects `cmdlineArgs`, `appExit`, `agentDefaultModel`, `agents`, and `sessions`; booting without `base` or equivalent providers fails activation.
- **Session adoption restrictions (`--session-id`)**: `resolveAgent` requires both `sessionPersistence` and `sessionQuery`, rejects unknown IDs, refuses live in-process sessions, refuses `subagent`-origin sessions, refuses sessions running under an `agentPreset`, and requires `header.cwd` to equal the current working directory.
- **Interactive credentials and HMR disabled**: `game-agent.patch.yml` disables `hmr`, `credentials`, and `authorization`, so provider API keys must come from process environment / `.env` sources rather than interactive credential stores.
- **Per-event NDJSON byte caps**: In `--json` mode, strings and object keys are truncated at `MAX_STRING_BYTES` (`8192`) and non-terminal events at `MAX_EVENT_BYTES` (`32768`), while step `usage` is omitted if any retry attempt lacked usage data.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
