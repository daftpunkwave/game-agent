---
description: "The credentials package group: secret reference and record contracts (ctx.credentials), file-backed storage, and interactive authorization flows (ctx.authorization)."
kind: "package-group"
---

# credentials/ — Credential Storage and Authorization

English | [中文](README.zh.md)

## Summary

The `credentials/` group decouples secret storage, secret consumption, and interactive login flows across **game-agent**. Settings and plugins carry symbolic `CredentialRef` names or `<scope>/<id>` `CredentialKey` addresses rather than raw secrets, while `CredentialProvider` implementations own storage and masking. Interactive login flows run through `ctx.authorization`, leaving the human surface responsible only for notices and prompts. Runtime code never caches resolved credentials across operations, so updated secrets take effect immediately without restarting plugins.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Three packages split the abstract credential seam, its local YAML-plus-env provider, and human-in-the-loop authorization:

| Package | Service / Key | Role |
|---|---|---|
| [`authorization/`](authorization/README.md) | `ctx.authorization` (`AuthorizationService`) | Registry and lifecycle owner for plugin-owned interactive credential flows |
| [`credentials/`](credentials/README.md) | `ctx.credentials` (`CredentialProvider`) | Abstract seam for `CredentialRef` and `CredentialKey` storage, resolution, and API-key validation |
| [`credentials-local/`](credentials-local/README.md) | `LocalCredentialProvider` | File-backed provider over `$GAME_AGENT_HOME/.credentials.yaml` layered above process and `.env` fallbacks |

<a id="related-documentation"></a>
## Related documentation

- [LLM subsystem](../../docs/subsystems/llm.md) — shows how model adapters consume `ctx.credentials` and `ctx.authorization`.
- [Kernel Primer](../../docs/kernel-primer.md) — explains capability seams, service injection, and fiber-scoped cleanup.
- [Execution and Sandbox subsystem](../../docs/subsystems/execution-and-sandbox.md) — covers launch-environment isolation and subprocess secret scrubbing.

<a id="dev-note"></a>
## Dev Note

None.
