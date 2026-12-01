---
description: "基于文件（$GAME_AGENT_HOME/.credentials.yaml）的凭证提供方，叠加继承进程环境变量、工作目录 .env 与用户 .env 回退层，支持原子锁写入与热重载。"
kind: "package-reference"
---

# @game-agent/credentials-local

[English](README.md) | 中文

## 概述

`@game-agent/credentials-local` 基于 `$GAME_AGENT_HOME/.credentials.yaml`（`DOCUMENT_VERSION = 1`）实现 `ctx.credentials`，并按优先级叠加继承的进程环境变量、`<cwd>/.env` 与 `$GAME_AGENT_HOME/.env` 回退层。本包通过跨进程文件锁、`0o600` 原子写入与 `chokidar` 热重载同时支持引用写入（`set`/`unset`）和插件记录修改（`modifyRecord`/`deleteRecord`）。交互式或守护进程部署应选用本包；仅读取启动期环境变量的单次运行则可省略。POSIX 平台会在加载和重载时校验仅限属主可读权限，Windows 则交由系统 ACL 控制。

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

挂载 `@game-agent/credentials-local` 即可为 `ctx.credentials` 提供 `LocalCredentialProvider`，由属主私有的 YAML 文档与多层环境回退共同支撑读写。

### 何时选用

当用户或授权流程需要将凭证持久化至 `.credentials.yaml`，或需要在不重启的情况下热发布外部编辑变更时，选用 `@game-agent/credentials-local`。若将其移除（例如 [`@game-agent/headless`](../../bundle/headless/README.zh.md)），调用 `resolveCredentialRef()` 的消费方将仅通过 `@game-agent/launch-environment` 读取启动期进程环境变量与 `.env` 文件。

### 最小配置

在 profile 补丁中挂载本插件（所有配置字段均可选）：

```yaml
- id: credentials
  name: '@game-agent/credentials-local'
  config:
    watch: true
    debounceMs: 100
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `path` | `string` | `$GAME_AGENT_HOME/.credentials.yaml` | 显式指定凭证 YAML 文件路径；设置后覆盖 `gameAgentHome` |
| `gameAgentHome` | `string` | `$GAME_AGENT_HOME` 或 `~/.game-agent` | 未设置 `path` 时用于定位 `.credentials.yaml` 的主目录 |
| `watch` | `boolean` | `true` | 是否启用 `chokidar` 文件监听并热发布外部编辑变更 |
| `debounceMs` | `number` | `100` | 重新加载变更前等待写入稳定的防抖毫秒数（`>= 0`） |

`Config`、`resolveSpec` 与 `parseCredentialsDocument` 的完整实现见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明存储优先级、并发写锁、格式校验与监听异常收敛；配置方式见 [使用本包](#use-this-package)。

### 设计概念

`LocalCredentialProvider` 按严格优先级解析 `CredentialRef`：受管 `.credentials.yaml`（`source: 'file'`）> 继承的进程环境变量（`source: 'env'`）> 启动目录 `<cwd>/.env`（`source: 'project-env'`）> `$GAME_AGENT_HOME/.env`（`source: 'user-env'`）。`CredentialKey` 记录仅存于 `.credentials.yaml` 的 `records:` 节中，不设环境回退层。所有写入均进入进程内单一 `operations` 串行链：以 `0o700` 创建父目录、获取跨进程文件锁（`withFileLock`，等待上限 `DOCUMENT_LOCK_WAIT_MS = 30_000` ms）、与磁盘最新内容对账防覆盖、校验键语法及 JSON 往返合法性，再通过 `@game-agent/atomic-write` 以 `0o600` 原子落盘并触发 seam 变更事件。启动时若检测到预发布时期的扁平 YAML 布局（无 `version` 键），会通过 `renderFlatLayoutMigration` 在持锁状态下一次性升级至 `version: 1`（`refs:`）。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `LocalCredentialProvider`、`Config`、`resolveSpec`、`parseCredentialsDocument` 与 `renderFlatLayoutMigration` |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/credentials`](../credentials/README.zh.md) — 本提供方实现的抽象 `ctx.credentials` seam 与键语法契约。
- [`@game-agent/authorization`](../authorization/README.zh.md) — 通过 `modifyRecord` 提交授权记录的交互式授权 seam。
- [`@game-agent/launch-environment`](../../util/launch-environment/README.zh.md) — 提供进程环境变量与 `.env` 回退层。
- [`@game-agent/atomic-write`](../../util/atomic-write/README.zh.md) — 提供 `withFileLock` 跨进程锁与 `0o600` 原子写入原语。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `@game-agent/credentials-local` 在带外读取和持久化密钥文件，不向模型注入提示词或工具。

#### KV Cache 影响

无；读写 `.credentials.yaml` 与监听重载均不会改变系统提示词、工具 schema 或消息前缀。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

`@game-agent/credentials-local` 当前具备以下已验证的运行时约束：

- 仅在 POSIX 校验权限位：`assertOwnerOnly` 在 POSIX 上拒绝包含组/其他用户读权限位（`mode & 0o077 !== 0`）的文件，但在 Windows（`win32`）上会跳过该检查而依赖文件系统 ACL。
- 共享 30 秒锁等待上限：`refs` 与 `records` 共用同一份文件锁，默认竞争等待上限固定为 `30_000` ms（`DOCUMENT_LOCK_WAIT_MS`）。
- 仅受管文件可写：`set()` 与 `unset()` 只修改 `.credentials.yaml`；回退 `.env` 文件与进程环境变量始终为只读。
- 启动与重载失败策略不对称：格式错误的 YAML 或 `refs`/`records` 中的非法字段会阻止启动；运行期热重载失败则仅记录告警并保留上一份有效快照，而 `version`/`refs`/`records` 之外的未知顶层键会被原样保留并忽略解析。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
