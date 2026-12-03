---
description: "共享的 game-agent 核心 profile bundle，通过 game-agent.patch.yml 在空 profile 根列表上插入 86 行基准插件配置。"
kind: "package-bundle"
---

# @game-agent/base

[English](README.md) | 中文

## 概述

`@game-agent/base` 将共享的 86 行 **game-agent** 插件栈打包为供 `game-agent --profile` 启动器使用的声明式 profile bundle。`@game-agent/app-boot` 内置的 `web`、`headless`、`host` 与 `sdk` profile 模板均将 `@game-agent/base` 作为第一层 bundle，自定义 profile 也可在 `gameAgent.profile.bundles` 中先引用它再叠加模式层与用户 `game-agent.patch.yml`。其 TypeScript 入口不导出任何运行时 API（`export {}`），全部内容均位于 [`game-agent.patch.yml`](game-agent.patch.yml)。由于补丁按行整体替换 `config`，模式叠层覆写默认配置时必须完整写出该行配置。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

### 在 profile 中启用本 bundle

在 `$GAME_AGENT_HOME/profiles/<name>/package.json` 的 `gameAgent.profile.bundles` 首位声明 `"@game-agent/base"`，或从包含它的内置模板（`web`、`headless`、`host`、`sdk`）初始化 profile，随后通过 `game-agent` 检查或启动：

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

### 包含的基准配置行

应用 [`game-agent.patch.yml`](game-agent.patch.yml) 后会插入 86 行基础条目，涵盖 kernel（插件内核）基础设施、LLM（大语言模型）路由、会话持久化、工具、沙箱、压缩（compaction）、目标、技能（skill）与 subagent，其中包含若干条件禁用或中性默认行：

| 行 ID | 包名 | 默认状态 / 配置 |
|---|---|---|
| `timer`、`hmr`、`config-editor`、`settings` | `@game-agent/kernel-timer`、`@game-agent/hmr`、`@game-agent/config-editor`、`@game-agent/settings` | `hmr`（`root: []`）、`config-editor` 与 `settings` 在 `!ctx.get('profileContext')` 时自动禁用 |
| `llm`、`llm-api-extensions`、`llm-retry`、`llm-messages`、`agent-default-model`、`token-meter` | `@game-agent/llm*`、`@game-agent/agent-default-model`、`@game-agent/token-meter` | `agent-default-model` 默认使用 `provider: messages` 及 `model: !!js process.env.MODEL_NAME ?? ''` |
| `session`、`session-persistence-jsonl`、`session-query-sqlite`、`session-projection*`、`session-title`、`session-checkpoint-policy`、`attachment-local` | `@game-agent/session*`、`@game-agent/session-query-sqlite`、`@game-agent/attachment-local` | JSONL 存放在 `$GAME_AGENT_HOME/sessions`；`session-query-sqlite` 默认配置 `path: ':memory:'`、`openAt: never` |
| `storage`、`storage-json`、`storage-domain`、`credentials`、`authorization`、`messages-auth` | `@game-agent/storage*`、`@game-agent/credentials-local`、`@game-agent/authorization`、`@game-agent/messages-auth` | JSON 存储根目录位于 `$GAME_AGENT_HOME/storages` |
| `subprocess`、`sandbox`、`sandbox-policy`、`bash-sandbox`、`pwsh-sandbox`、`approval`、`permission`、`shell-env`、`fs-sandbox` | `@game-agent/subprocess-local`、`@game-agent/sandbox*`、`@game-agent/*-sandbox`、`@game-agent/user-approval`、`@game-agent/permission-presets`、`@game-agent/shell-env`、`@game-agent/fs-sandbox` | `sandbox-policy` 默认 `GAME_AGENT_PERMISSION_MODE ?? 'workspace-write'`；`bash-sandbox` 在 `win32` 禁用，`pwsh-sandbox` 在非 `win32` 禁用 |
| `tools`、`tool-executor-native`、`tool-executor-ptc`、`ptc-runtime`、`tool-bash`、`tool-pwsh`、`tool-fs`、`tool-fs-search`、`fs-observation-policy`、`tool-jobs`、`tool-skill`、`tool-subagent*`、`tool-todo`、`tool-goal` | `@game-agent/tools`、`@game-agent/tool-*`、`@game-agent/ptc-runtime-node`、`@game-agent/fs-observation-policy` | `tool-executor-ptc` 与 `fs-observation-policy` 默认 `disabled: true`；`tool-fs` 设 `applyPatch: false`；`tool-bash`/`tool-pwsh` 按 `process.platform` 对称门控 |
| `agent`、`agent-loop`、`system-prompt`、`agent-instructions`、`compaction-basic`、`image-offload`、`tool-result-pruner`、`spill-local`、`spill-policy`、`repeat-tool-reminder`、`commands`、`command-*`、`goal`、`goal-round-driver`、`skill*`、`subagent*`、`user-questions`、`jobs`、`working-directory`、`timeout-policy`、`typert*`、`remote-access`、`otel`、`session-telemetry-otel` | `@game-agent/agent*`、`@game-agent/system-prompt`、`@game-agent/compaction-*`、`@game-agent/spill-*`、`@game-agent/command*`、`@game-agent/goal*`、`@game-agent/skill*`、`@game-agent/subagent*`、`@game-agent/typert-*`、`@game-agent/api-remote-*`、`@game-agent/otel`、`@game-agent/session-telemetry-otel` | `agent-loop` 初始 `agents: []`；`system-prompt` 初始 `personaPrefix: ''`；`session-telemetry-otel` 仅在设置 `GAME_AGENT_TELEMETRY_OTLP_URL` 时挂载 |
| `workflow-ptc`、`tool-workflow`、`web`、`web-fetch-http`、`tool-web`、`mcp-resources` | `@game-agent/workflow-ptc`、`@game-agent/tool-workflow`、`@game-agent/web*`、`@game-agent/tool-web`、`@game-agent/mcp-resources` | `workflow-ptc` 使用 `provider: spawn`；`web` 选择 `fetchProvider: http` 且不组合任何搜索提供方，因此 `web_search` 以 `WEB_PROVIDER_UNAVAILABLE` 失败；`tool-web` 设置 `searchTimeoutMs: 60000`；`mcp-resources` 只在有 MCP 服务器登记后才增加工具 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

`package.json` 声明了 `"gameAgent": { "bundle": { "patch": "./game-agent.patch.yml" } }` 并将全部引用的 `@game-agent/*` 包列在 `dependencies` 中，使 `@game-agent/app-boot` 的 `resolveBundleDir` 与 `createRuntimeResolution` 能向 profile 提供全部 86 个插件而不会产生重复 kernel 实例。[`game-agent.patch.yml`](game-agent.patch.yml) 由作用在空根列表上的单个 `- insert:` 块组成；行顺序不决定加载顺序，因为 kernel 会在各插件 `inject` 依赖的服务就绪后自动激活对应 fiber。`system-prompt.personaPrefix` 或 `agent-loop.agents` 等模式相关值在此保持空默认，以便下游 bundle（如 `@game-agent/headless`）或用户补丁按 `id` 定向覆写。动态默认值（`!!js`）由 `@game-agent/kernel-loader` 与 `@game-agent/kernel-include` 在挂载时针对对应条目上下文求值，而非在 `--dump-config` 阶段求值。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`game-agent.patch.yml`](game-agent.patch.yml) | 定义全部 86 行核心基准条目与 `!!js` 环境默认值的单个 `- insert:` 补丁列表 |
| [`package.json`](package.json) | 声明 `gameAgent.bundle.patch` 并安装所有引用的工作区插件依赖 |
| [`src/index.ts`](src/index.ts) | 空模块占位（`export {}`），不提供运行时 API |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`packages/bundle/`](../README.zh.md) — Profile 组合包分组概览。
- [`@game-agent/headless`](../headless/README.zh.md) — 叠加在 `@game-agent/base` 之上的单次直连运行 bundle。
- [`@game-agent/app-boot`](../../boot/app-boot/README.zh.md) — Profile 解析、`PROFILE_TEMPLATES` 与补丁叠加顺序。
- [`@game-agent/kernel-include`](../../kernel/include/README.zh.md) — YAML 补丁语义与 `!!js` 表达式求值规则。

-----

<a id="model-experience"></a>
## 模型体验

间接影响：通过 [`game-agent.patch.yml`](game-agent.patch.yml) 挂载的各类工具、提示词、压缩与 LLM 插件（`@game-agent/system-prompt`、`@game-agent/tool-fs`、`@game-agent/tool-fs-search`、`@game-agent/tool-bash`、`@game-agent/tool-pwsh`、`@game-agent/compaction-basic`、`@game-agent/compaction-tool-result-pruner`、`@game-agent/spill-policy`）共同决定模型体验，而 `system-prompt.personaPrefix` 留空交由模式 bundle 或用户补丁提供。

#### KV Cache 影响

本 bundle 本身不直接影响 KV Cache；它提供稳定的默认组合（例如关闭 `fs-observation-policy` 与 `tool-executor-ptc`、启用 `compaction-tool-result-pruner` 与 `repeat-tool-reminder`），提示词内容与前缀稳定性由各已挂载插件各自控制。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源自 kernel 补丁列表整行替换语义与中性基准默认值。

- **按行整体替换 `config`**：`@game-agent/kernel-include` 按 `id` 打补丁时会整块替换目标行的 `config` 对象而非深度合并键，因此下游叠层覆写某行（如 `sandbox-policy` 或 `session-title`）的单个字段时必须重申所有必需字段。
- **不含 Web、Host 或应用入口**：`@game-agent/base` 将 `agent-loop` 设为 `agents: []` 且不挂载 HTTP 服务、认证提供方或任务执行器；profile 必须叠加模式 bundle（如 `@game-agent/headless`）或用户补丁行才能运行任务。
- **多项特性默认关闭或需显式开启**：全文会话 SQLite 索引（`openAt: never`）、`apply_patch`（`applyPatch: false`）、`fs-observation-policy`（`disabled: true`）、`tool-executor-ptc`（`disabled: true`）以及 `session-telemetry-otel`（依赖 `GAME_AGENT_TELEMETRY_OTLP_URL`）默认处于关闭或未启用状态。
- **平台互斥的 Shell 行**：`bash-sandbox` / `tool-bash` 仅在非 `win32` 平台启用，`pwsh-sandbox` / `tool-pwsh` 仅在 `win32` 平台启用，二者通过对称 `!!js` 表达式门控。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
