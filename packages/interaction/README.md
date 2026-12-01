---
description: "The interaction package group: user approvals, structured questions, action cards, slash commands, and permission presets."
kind: "package-group"
---

# interaction/ — User Interaction, Commands, and Approvals

English | [中文](README.zh.md)

## Summary

The `interaction` group owns human-in-the-loop interaction seams and UI workflows for **game-agent**. It includes scoped approval gates ([`user-approval`](user-approval/README.md)), bundled permission presets ([`permission-presets`](permission-presets/README.md)), human question prompts ([`user-questions`](user-questions/README.md) and [`tool-ask-user`](tool-ask-user/README.md)), human slash commands ([`commands`](commands/README.md)), and post-answer [`action-cards`](action-cards/README.md).

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Six plugins live directly under `packages/interaction/`:

| Package | Service Key | Role |
|---|---|---|
| [`action-cards/`](action-cards/README.md) | `ctx.actionCards` | Action card fences below answers, durable card state, and user action dispatch |
| [`commands/`](commands/README.md) | `ctx.commands` | Scoped human slash-command registry (`CommandRuntime`) and built-in token resolver |
| [`permission-presets/`](permission-presets/README.md) | `ctx.permissionPresets` | Unified presets (`workspace-write`, `danger-full-access`) coordinating sandbox and approval knobs |
| [`tool-ask-user/`](tool-ask-user/README.md) | — | Model-facing `ask_user_question` tool (`legacy` blocking or `timed` continuation modes) |
| [`user-approval/`](user-approval/README.md) | `ctx.approval` | Scoped `approval/request` waterfall gate with fail-closed default and `ask`/`never` policy |
| [`user-questions/`](user-questions/README.md) | `ctx.userQuestions` | Scoped `user-questions/request` waterfall seam and durable question projection state |

<a id="related-documentation"></a>
## Related documentation

- [`packages/`](../README.md) — workspace package index and layer rules.
- [`sandbox/`](../sandbox/README.md) — sandbox mode policy paired with `permission-presets`.
- [Session Subsystem](../../docs/subsystems/session.md) — interactive approvals, commands, and context lifecycle.

<a id="dev-note"></a>
## Dev Note

None.
