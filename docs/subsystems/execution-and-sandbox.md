# Execution and Sandbox Subsystem

English | [中文](execution-and-sandbox.zh.md)

The execution and sandbox groups separate **capability seams** (`Service` definitions) from host implementations and OS-level process confinement across filesystem, shell, subprocess, PTC, and background work.

## Filesystem, shell, and OS confinement

| Group | Seam (`ctx.*`) | Implementations & Policies |
|---|---|---|
| [`fs`](../../packages/fs/README.md) | `ctx.fs` (`fs/write-intent`, `fs/edit-intent`, `fs/delete-intent`, `fs/observed`) | `fs-local`, `fs-sandbox` (write-fenced to workspace + temp roots), `fs-observation-policy` (read-before-edit guards), `fs-patch`, `tool-fs`, `tool-fs-search` (`@vscode/ripgrep`), `tool-str-replace-editor` |
| [`sandbox`](../../packages/sandbox/README.md) | `ctx.sandbox`, `ctx.sandboxPolicy` | `sandbox-local` (`bwrap` / Landlock on Linux, Seatbelt on macOS, ACL restricted-token runner via `sandbox-windows-acl` on Windows — fail-closed) |
| [`subprocess`](../../packages/subprocess/README.md) | `ctx.subprocess` | `subprocess-local` with env scrubbing (`SENSITIVE_ENV_PATTERN`, `scrubbedParentEnv`), bounded output spill, and `win32-process` Job Object primitives |
| [`shell`](../../packages/shell/README.md) & [`terminal`](../../packages/terminal/README.md) | `ctx.shell`, `ctx.shellEnv`, `ctx.terminals` | `bash-local`, `bash-sandbox`, `pwsh-local`, `pwsh-sandbox`, persistent PTY `terminal-bash`, and model tools (`tool-bash`, `tool-pwsh`, `*-persistent`) |

## Programmatic tool calling, spill, jobs, and utilities

| Group | Primary Role | Key Packages |
|---|---|---|
| [`ptc-runtime`](../../packages/ptc-runtime/README.md) | Execute model-written scripts against async host tool bindings | `ptc-runtime` (`ctx.ptcRuntime`), `ptc-runtime-node` (`NodePtcRuntime`) |
| [`spill`](../../packages/spill/README.md) | Retain oversized tool outputs cleanly with recoverable locators | `spill` (`ctx.spillStore`), `spill-local`, `spill-policy` |
| [`jobs`](../../packages/jobs/README.md) & [`subagent`](../../packages/subagent/README.md) | Background process supervision and in-process subagent spawning/forking | `jobs`, `jobs-local`, `tool-jobs`, `subagent`, `subagent-spawn-in-process`, `subagent-fork-in-process`, `tool-subagent*` |
| [`workflow`](../../packages/workflow/README.md), [`mcp`](../../packages/mcp/README.md), [`web`](../../packages/web/README.md), [`deliverables`](../../packages/deliverables/README.md) | Sandboxed PTC multi-agent orchestration, non-game MCP server tools, replaceable web search/fetch, and turn deliverable tracking | `workflow`, `workflow-ptc`, `tool-workflow`, `mcp-client`, `mcp-resources`, `mcp-manager`, `web`, `web-fetch-http`, `tool-web`, `deliverable-file-references`, `tool-present`, `workspace-changes` |
| [`workspace`](../../packages/workspace/README.md), [`native`](../../packages/native/README.md), [`util`](../../packages/util/README.md) | Workspace identity, host OS inspection, explicit ports, and foundational helpers | `workspace`, `native/system`, `util/ports` (`Clock`, `Rng`, `IdSource`), `util/error`, `util/atomic-write`, `util/home-paths`, `util/ripgrep` |
