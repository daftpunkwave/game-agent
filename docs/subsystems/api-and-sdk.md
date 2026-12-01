# API, SDK, Host, Boot, and Bundles

English | [中文](api-and-sdk.zh.md)

These groups handle configuration boot, profile composition bundles, generated Typert RPC contracts, Web/SDK transport servers, persistent settings/storage, and test support harnesses.

## Profile boot, bundles, and host runtime

| Group | Packages | Responsibility |
|---|---|---|
| [`boot`](../../packages/boot/README.md) | `app` (`GameAgentHost`, `createAppContext`), `app-boot`, `cmdline`, `config-editor`, `hmr` | Ordered profile bootstrapping from `$GAME_AGENT_HOME`, layered `.env` loading, CLI arg handoff, patch config editing, and kernel game-agent scheduling |
| [`bundle`](../../packages/bundle/README.md) | `base` (`@game-agent/base`), `headless` (`@game-agent/headless`) | Declarative `game-agent.patch.yml` profile layers (`base` core stack; `headless` direct CLI runner without Web/HTTP host) |
| [`host`](../../packages/host/README.md) | `webserver`, `authentication-token`, `directory-picker`, `frontend-static`, `plugin-inventory` | HTTP/HTTPS/upgrade routing, token authentication, native/browse workspace picking, static SPA serving, and loader projection |

## Typert RPC, BFF controllers, and SDK transport

| Group | Packages | Responsibility |
|---|---|---|
| [`typert`](../../packages/typert/README.md) | `protocol`, `generator`, `registry`, `loader` | Build-time TypeScript reflection (`scripts/generate-typert.ts`), `./typert` / `./remote` artifacts, `@Remote` metadata, and automatic loader mounting |
| [`api`](../../packages/api/README.md) | `remote-gateway`, `remote-access`, `remotes`, `job-controller`, `session-controller`, `settings-controller`, `terminal-controller`, `workspace-controller`, `workspace-files` | Method-level access control and typed Remote BFF owners across sessions, jobs, settings, terminals, and workspace files |
| [`sdk`](../../packages/sdk/README.md) & [`client`](../../packages/client/README.md) | `sdk-protocol`, `sdk-jsonrpc-server`, `connection`, `file-upload` | Newline-delimited JSON-RPC over stdio (`shutdown` / EOF lifecycle) and browser/client transport and upload bindings |

## Storage, settings, identity, and test support

| Group | Packages | Responsibility |
|---|---|---|
| [`settings`](../../packages/settings/README.md), [`storage`](../../packages/storage/README.md), [`identity`](../../packages/identity/README.md) | `settings`, `storage`, `storage-domain`, `storage-json`, `storage-sqlite`, `anonymous-user-id` | Domain-partitioned JSON/SQLite storage, layered runtime settings, and anonymous installation IDs |
| [`test-support`](../../packages/test-support/README.md) | `agent-loop-testkit`, `llm-mock-server`, `llm-replay`, `loader-smoke`, `session-snapshot`, `tool-testkit` | Deterministic harnesses, mock/replay LLM servers, loader smoke helpers, and snapshot utilities for workspace tests |
