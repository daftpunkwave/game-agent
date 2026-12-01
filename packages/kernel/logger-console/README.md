---
description: "Console log exporter plugin (@game-agent/kernel-logger-console): formats and prints @game-agent/kernel logger messages with colors, timestamps, time diffs, and label alignment."
kind: "package-reference"
---

# @game-agent/kernel-logger-console

English | [中文](README.zh.md)

## Summary

`@game-agent/kernel-logger-console` exports `ConsoleExporter`, a plugin that registers itself with `ctx.logger.exporter()` to format and print `@game-agent/kernel` log messages to the console. It supports conditional Node.js (`supports-color` + `util.inspect` `%o`/`%O` formatters) and browser (`default` export) targets, configurable timestamp formats (`showTime`), elapsed diffs (`showDiff`), color depth (`colors`), and aligned logger name labels (`label`). Choose this package whenever kernel logs should render readably on stdout or in browser developer consoles. It outputs to `console.log` without structured file rotation.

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

Mount `@game-agent/kernel-logger-console` on the root `Context` (or in a Kernel YAML entry) to attach `ConsoleExporter` to `ctx.logger`.

### When to choose it

Choose `@game-agent/kernel-logger-console` for human-readable terminal or browser console output from `ctx.logger(name)`. For structured OpenTelemetry log pipelines instead of terminal output, use an OTel exporter rather than `ConsoleExporter`.

### Minimal configuration

Mount `@game-agent/kernel-logger-console` in Kernel YAML with optional formatting controls:

```yaml
- id: logger-console
  name: '@game-agent/kernel-logger-console'
  config:
    showTime: 'yyyy-MM-dd hh:mm:ss '
    showDiff: false
```

| Field | Type | Default | Description |
|---|---|---|---|
| `colors` | `false \| 0 \| 1 \| 2 \| 3` | Auto (`supportsColor.stdout.level` in Node, `false` in browser) | ANSI color support level (`ColorSupportLevel`) |
| `maxLength` | `number` | `undefined` | Optional formatted message truncation length |
| `levels` | `Record<string, number>` | `undefined` | Per-logger level overrides |
| `showDiff` | `boolean` | `false` | Appends `+duration` since the previous message |
| `showTime` | `string` | `'yyyy-MM-dd hh:mm:ss '` | `Time.template()` timestamp format prefix |
| `label` | `LabelStyle` | `undefined` | Logger label `{ width?, margin?, align?: 'left' \| 'right' }` |

See [`src/shared.ts`](src/shared.ts) and [`src/index.ts`](src/index.ts) for `ConsoleExporter` and `ConsoleExporter.Config`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how Node/browser entry splitting and log formatting work; configuration is covered in [Use this package](#use-this-package).

### Design concept

`package.json` maps the `.` export condition `node` to `src/index.ts` and `default` to `src/browser.ts`, both extending the shared `ConsoleExporter` base class in `src/shared.ts`. In its constructor, `ConsoleExporter` merges `getDefaults()` with `config` and calls `ctx.logger.exporter(this)`. `render(message)` formats the optional timestamp via `Time.template()`, computes a color code per logger name (`Logger.code()`), aligns the badge and `[I]`/`[W]`/`[E]` prefix, indents multi-line formatted bodies, and optionally appends `Time.format(diff)`. The Node subclass detects `supportsColor.stdout` and attaches `util.inspect` formatters for `%o` and `%O`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Node.js entry adding `supports-color` defaults and `util.inspect` `%o`/`%O` formatters |
| [`src/browser.ts`](src/browser.ts) | Browser entry wrapping `ConsoleExporter` without Node built-ins |
| [`src/shared.ts`](src/shared.ts) | `ConsoleExporter` base class, `Config` schema, `LabelStyle`, and `render()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/kernel/`](../README.md) — group overview of the kernel family.
- [`@game-agent/kernel`](../kernel/README.md) — provides `LoggerService`, `Logger`, `Message`, and `Exporter`.
- [`@game-agent/kit`](../kit/README.md) — supplies `Time.template()` and `Time.format()` used by `ConsoleExporter.render()`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/kernel-logger-console` only formats and writes kernel diagnostic logs to the console without touching LLM context or tools.

#### KV Cache effect

None, as `@game-agent/kernel-logger-console` emits no model-facing prompts or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect its console-only formatting role:

- **Console stdout only**: `export()` calls `console.log(this.render(message))` directly and does not write log files, rotate files, or stream structured JSON records.
- **Shared browser entry omits `util.inspect`**: The browser conditional export in [`src/browser.ts`](src/browser.ts) omits Node's `util.inspect` `%o`/`%O` formatters and `supports-color` detection.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
