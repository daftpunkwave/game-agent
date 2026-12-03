---
description: "The shared game-agent core profile bundle inserting 86 baseline plugin rows over an empty profile root via game-agent.patch.yml."
kind: "package-bundle"
---

# @game-agent/base

English | [中文](README.zh.md)

## Summary

`@game-agent/base` packages the shared 86-row **game-agent** plugin stack as a declarative profile bundle for `game-agent --profile` launchers. Shipped `web`, `headless`, `host`, and `sdk` profile templates in `@game-agent/app-boot` list `@game-agent/base` as their first bundle layer, and custom profiles compose it in `gameAgent.profile.bundles` before mode overlays or user `game-agent.patch.yml` patches. Its TypeScript entry exports nothing at runtime (`export {}`); all substance lives in [`game-agent.patch.yml`](game-agent.patch.yml). Because patches replace each targeted row's `config` wholesale, mode overlays must restate full row configs when overriding defaults.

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

Declare `"@game-agent/base"` first in `gameAgent.profile.bundles` inside `$GAME_AGENT_HOME/profiles/<name>/package.json`, or initialize a profile from a shipped template that includes it (`web`, `headless`, `host`, or `sdk`) and inspect or run it with `game-agent`:

```json
{
  "name": "game-agent-profile-custom",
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
pnpm game-agent --profile custom --from-default-profile headless "summarize this workspace"
pnpm game-agent --profile custom --dump-default-config
pnpm game-agent --profile custom --patch ./override.yml "run checks"
```

### What you get

Applying [`game-agent.patch.yml`](game-agent.patch.yml) inserts 86 baseline rows covering kernel infrastructure, LLM routing, session persistence, tools, sandboxing, compaction, goals, skills, and subagents, including several conditionally disabled or neutral rows:

| Row ID | Package | Default state / configuration |
|---|---|---|
| `timer`, `hmr`, `config-editor`, `settings` | `@game-agent/kernel-timer`, `@game-agent/hmr`, `@game-agent/config-editor`, `@game-agent/settings` | `hmr` (`root: []`), `config-editor`, and `settings` disable themselves when `!ctx.get('profileContext')` |
| `llm`, `llm-api-extensions`, `llm-retry`, `llm-messages`, `agent-default-model`, `token-meter` | `@game-agent/llm*`, `@game-agent/agent-default-model`, `@game-agent/token-meter` | `agent-default-model` defaults to `provider: messages` and `model: !!js process.env.MODEL_NAME ?? ''` |
| `session`, `session-persistence-jsonl`, `session-query-sqlite`, `session-projection*`, `session-title`, `session-checkpoint-policy`, `attachment-local` | `@game-agent/session*`, `@game-agent/session-query-sqlite`, `@game-agent/attachment-local` | JSONL under `$GAME_AGENT_HOME/sessions`; `session-query-sqlite` defaults to `path: ':memory:'`, `openAt: never` |
| `storage`, `storage-json`, `storage-domain`, `credentials`, `authorization`, `messages-auth` | `@game-agent/storage*`, `@game-agent/credentials-local`, `@game-agent/authorization`, `@game-agent/messages-auth` | JSON storage under `$GAME_AGENT_HOME/storages` |
| `subprocess`, `sandbox`, `sandbox-policy`, `bash-sandbox`, `pwsh-sandbox`, `approval`, `permission`, `shell-env`, `fs-sandbox` | `@game-agent/subprocess-local`, `@game-agent/sandbox*`, `@game-agent/*-sandbox`, `@game-agent/user-approval`, `@game-agent/permission-presets`, `@game-agent/shell-env`, `@game-agent/fs-sandbox` | `sandbox-policy` defaults to `GAME_AGENT_PERMISSION_MODE ?? 'workspace-write'`; `bash-sandbox` disables on `win32`, `pwsh-sandbox` disables off `win32` |
| `tools`, `tool-executor-native`, `tool-executor-ptc`, `ptc-runtime`, `tool-bash`, `tool-pwsh`, `tool-fs`, `tool-fs-search`, `fs-observation-policy`, `tool-jobs`, `tool-skill`, `tool-subagent*`, `tool-todo`, `tool-goal` | `@game-agent/tools`, `@game-agent/tool-*`, `@game-agent/ptc-runtime-node`, `@game-agent/fs-observation-policy` | `tool-executor-ptc` and `fs-observation-policy` start `disabled: true`; `tool-fs` sets `applyPatch: false`; `tool-bash`/`tool-pwsh` gate symmetrically by `process.platform` |
| `agent`, `agent-loop`, `system-prompt`, `agent-instructions`, `compaction-basic`, `image-offload`, `tool-result-pruner`, `spill-local`, `spill-policy`, `repeat-tool-reminder`, `commands`, `command-*`, `goal`, `goal-round-driver`, `skill*`, `subagent*`, `user-questions`, `jobs`, `working-directory`, `timeout-policy`, `typert*`, `remote-access`, `otel`, `session-telemetry-otel` | `@game-agent/agent*`, `@game-agent/system-prompt`, `@game-agent/compaction-*`, `@game-agent/spill-*`, `@game-agent/command*`, `@game-agent/goal*`, `@game-agent/skill*`, `@game-agent/subagent*`, `@game-agent/typert-*`, `@game-agent/api-remote-*`, `@game-agent/otel`, `@game-agent/session-telemetry-otel` | `agent-loop` starts with `agents: []`; `system-prompt` starts with `personaPrefix: ''`; `session-telemetry-otel` mounts only when `GAME_AGENT_TELEMETRY_OTLP_URL` is set |
| `workflow-ptc`, `tool-workflow`, `web`, `web-fetch-http`, `tool-web`, `mcp-resources` | `@game-agent/workflow-ptc`, `@game-agent/tool-workflow`, `@game-agent/web*`, `@game-agent/tool-web`, `@game-agent/mcp-resources` | `workflow-ptc` uses `provider: spawn`; `web` selects `fetchProvider: http` and composes no search provider, so `web_search` fails with `WEB_PROVIDER_UNAVAILABLE`; `tool-web` sets `searchTimeoutMs: 60000`; `mcp-resources` adds tools only once an MCP server registers |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`package.json` declares `"gameAgent": { "bundle": { "patch": "./game-agent.patch.yml" } }` and lists every referenced `@game-agent/*` package in `dependencies` so `resolveBundleDir` and `createRuntimeResolution` in `@game-agent/app-boot` can supply all 86 plugins to the profile without duplicate kernel instances. [`game-agent.patch.yml`](game-agent.patch.yml) consists of one `- insert:` block over an empty root list; row order carries no activation meaning because the kernel starts each plugin once its `inject` services become active. Mode-specific values such as `system-prompt.personaPrefix` or `agent-loop.agents` remain empty defaults here so downstream bundles (`@game-agent/headless`) or user overlays can target rows by `id`. Dynamic defaults (`!!js`) are evaluated per entry by `@game-agent/kernel-loader` and `@game-agent/kernel-include` at mount time rather than during `--dump-config`.

### Source map

| File | Role |
|---|---|
| [`game-agent.patch.yml`](game-agent.patch.yml) | Single `- insert:` patch list defining all 86 baseline core rows and `!!js` environment defaults |
| [`package.json`](package.json) | Declares `gameAgent.bundle.patch` and installs all referenced workspace plugin dependencies |
| [`src/index.ts`](src/index.ts) | Empty module marker (`export {}`); carries no runtime API |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/bundle/`](../README.md) — group overview of profile bundle layers.
- [`@game-agent/headless`](../headless/README.md) — one-shot direct runner bundle layered on top of `@game-agent/base`.
- [`@game-agent/app-boot`](../../boot/app-boot/README.md) — profile resolution, `PROFILE_TEMPLATES`, and patch stacking order.
- [`@game-agent/kernel-include`](../../kernel/include/README.md) — YAML patch semantics and `!!js` expression evaluation.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through the mounted tool, prompt, compaction, and LLM plugins declared in [`game-agent.patch.yml`](game-agent.patch.yml) (`@game-agent/system-prompt`, `@game-agent/tool-fs`, `@game-agent/tool-fs-search`, `@game-agent/tool-bash`, `@game-agent/tool-pwsh`, `@game-agent/compaction-basic`, `@game-agent/compaction-tool-result-pruner`, `@game-agent/spill-policy`), while leaving `system-prompt.personaPrefix` empty for mode bundles or user patches to supply.

#### KV Cache effect

This bundle has no direct KV Cache effect of its own; it pins stable defaults (such as disabling `fs-observation-policy` and `tool-executor-ptc` and enabling `compaction-tool-result-pruner` and `repeat-tool-reminder`) while leaving tool prompts and prefix stability to each mounted plugin.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints arise from kernel patch-list replacement semantics and baseline neutral defaults.

- **Wholesale `config` replacement per row**: Patching an entry by `id` in `@game-agent/kernel-include` replaces the row's entire `config` object rather than deep-merging keys, so downstream overlays overriding one field of a configured row (such as `sandbox-policy` or `session-title`) must restate all required fields.
- **No Web, Host, or app entry point**: `@game-agent/base` sets `agent-loop` `agents: []` and mounts no HTTP server, authentication provider, or task runner; profiles must layer a mode bundle (such as `@game-agent/headless`) or user patch rows to execute tasks.
- **Opt-in features disabled by default**: Full-text session SQLite indexing (`openAt: never`), `apply_patch` (`applyPatch: false`), `fs-observation-policy` (`disabled: true`), `tool-executor-ptc` (`disabled: true`), and `session-telemetry-otel` (gated on `GAME_AGENT_TELEMETRY_OTLP_URL`) remain inactive unless explicitly enabled in later layers or environment variables.
- **Platform-exclusive shell rows**: `bash-sandbox` / `tool-bash` are disabled on `win32`, while `pwsh-sandbox` / `tool-pwsh` are disabled on non-`win32` platforms via symmetric `!!js` expressions.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
