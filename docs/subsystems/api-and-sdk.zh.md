# API、SDK 与引导子系统

[English](api-and-sdk.md) | 中文

这一组包负责 profile 启动加载、可组合配置 bundle、构建期 Typert RPC 契约、Web/SDK 传输服务、持久设置/存储以及确定性测试支持套件。

## Profile 启动、组合包与宿主运行时

| 包分组 | 包含的包 | 职责 |
|---|---|---|
| [`boot`](../../packages/boot/README.zh.md) | `app`（`GameAgentHost`、`createAppContext`）、`app-boot`、`cmdline`、`config-editor`、`hmr` | 基于 `$GAME_AGENT_HOME` 的有序 profile 引导、分层 `.env` 加载、CLI 参数透传、配置补丁写入与游戏 agent 调度宿主 |
| [`bundle`](../../packages/bundle/README.zh.md) | `base`（`@game-agent/base`）、`headless`（`@game-agent/headless`）、`host-app`（`@game-agent/host-app`）、`web-app`（`@game-agent/web-app`）、`sdk-app`（`@game-agent/sdk-app`）、`sdk-minimal`（`@game-agent/sdk-minimal`） | 声明式 `game-agent.patch.yml` profile 配置层（`base` 提供核心栈；`headless` 无 HTTP 直接驱动单次运行；`host-app` 常驻远程宿主；`web-app` 托管 `apps/web/dist` 浏览器界面；`sdk-app` 与 `sdk-minimal` 是 stdio JSON-RPC 运行时） |
| [`host`](../../packages/host/README.zh.md) | `webserver`、`authentication-token`、`directory-picker`、`frontend-static`、`plugin-inventory` | HTTP/HTTPS 与升级路由、令牌认证、目录选择器、静态前端服务以及 Loader 插件状态投影 |

## Typert RPC、BFF 控制器与 SDK 传输

| 包分组 | 包含的包 | 职责 |
|---|---|---|
| [`typert`](../../packages/typert/README.zh.md) | `protocol`、`generator`、`registry`、`loader` | 构建期 TypeScript 类型反射（`scripts/generate-typert.ts`）、`./typert`/`./remote` 产物、`@Remote` 元数据与自动挂载 |
| [`api`](../../packages/api/README.zh.md) | `remote-gateway`、`remote-access`、`remotes`、`job-controller`、`session-controller`、`settings-controller`、`terminal-controller`、`workspace-controller`、`workspace-files` | 方法级访问控制与覆盖会话、后台任务、设置、终端及工作区文件的强类型 Remote 控制器 |
| [`sdk`](../../packages/sdk/README.zh.md) 与 [`client`](../../packages/client/README.zh.md) | `sdk-protocol`、`sdk-jsonrpc-server`、`sdk-client`、`attach`、`config`、`connection`、`file-upload`、`store`、`web`、`modules`、`hmr`、`locale`、`resources`、`script-realm*`、`shortcuts`、`ui-*` | 基于 stdio 的换行分隔 JSON-RPC 服务端与 TypeScript SDK 客户端、宿主/浏览器/Node 客户端传输、`game-agent attach` 终端客户端、Web 启动壳、模块系统、同步配置/存储/上传与浏览器 UI 插件 |

## 存储、设置、标识、实验性插件与测试支持

| 包分组 | 包含的包 | 职责 |
|---|---|---|
| [`settings`](../../packages/settings/README.zh.md)、[`storage`](../../packages/storage/README.zh.md)、[`identity`](../../packages/identity/README.zh.md) | `settings`、`storage`、`storage-domain`、`storage-json`、`storage-sqlite`、`anonymous-user-id` | 分域 JSON/SQLite 存储抽象与实现、分层运行时设置以及匿名安装标识 |
| [`experimental`](../../packages/experimental/README.zh.md) | `auto-review`、`session-inspector`、`session-search`、`timeline`、`tool-session-query`、`webhook`、`webhook-github` | 按需启用的宿主插件：工具授权模型审查、历史会话检索/检视、时间线规划与带签名 GitHub webhook 会话 |
| [`test-support`](../../packages/test-support/README.zh.md) | `agent-loop-testkit`、`client-runtime`、`llm-mock-server`、`llm-replay`、`loader-smoke`、`remote-mock`、`session-snapshot`、`tool-testkit` | 工作区测试使用的确定性循环工具集、jsdom 插槽/整机客户端测试运行时、模拟/回放 LLM 服务、Remote 流量 mock、Loader 冒烟助手与快照断言 |
