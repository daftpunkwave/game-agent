# 微内核子系统

[English](kernel.md) | 中文

仓库内置的 `packages/kernel/` 包组提供响应式微内核运行时，负责组合 **game-agent** 的各类服务、插件、配置 schema 与热重载流程。插件编写范式详见[微内核入门](../kernel-primer.zh.md)。

## 包含的包

| 目录 | 包名 | 职责 |
|---|---|---|
| [`kernel`](../../packages/kernel/kernel/README.zh.md) | `@game-agent/kernel` | `Context`、`Service` 基类、插件 fiber、`inject` 依赖声明、强类型事件总线（`serial`/`parallel`/`bail`/`waterfall`）与 `ctx.effect(...)` 可逆资源作用域 |
| [`kit`](../../packages/kernel/kit/README.zh.md) | `@game-agent/kit` | 微内核基础辅助函数（`compareCodeUnits`、二进制/深拷贝/相等判断及 `Volatile` 只读快照） |
| [`schema`](../../packages/kernel/schema/README.zh.md) | `@game-agent/schema` | 插件 `Config` 的声明式 `Schema` 校验、默认值填充、易变引用与 JSON Schema 生成 |
| [`group`](../../packages/kernel/group/README.zh.md) | `@game-agent/kernel-group` | 在配置树中编组一组插件条目 |
| [`loader`](../../packages/kernel/loader/README.zh.md) | `@game-agent/kernel-loader` | 基于声明式配置树加载、修补、协调与释放插件（`ctx.loader`） |
| [`include`](../../packages/kernel/include/README.zh.md) | `@game-agent/kernel-include` | 处理 YAML `$include`、叠层补丁与 `!!js` 表达式抽象语法树（`parseEntryYaml`、`stringifyEntryYaml`） |
| [`hmr`](../../packages/kernel/hmr/README.zh.md) | `@game-agent/kernel-hmr` | 开发态模块热替换协调（`ctx.hmr`、`hmr/change`、`hmr/reload`） |
| [`logger-console`](../../packages/kernel/logger-console/README.zh.md) | `@game-agent/kernel-logger-console` | 为微内核日志系统提供控制台格式化输出器（`ConsoleExporter`） |
| [`timer`](../../packages/kernel/timer/README.zh.md) | `@game-agent/kernel-timer` | 与插件生命周期绑定的定时器服务（`ctx.setTimeout`、`ctx.setInterval`），卸载时自动释放 |

## 关键保障

- **资源自动回收**：服务与插件通过 `ctx.effect` 注册副作用、监听器、定时器与子注册项，卸载或热重载插件时按逆序彻底回收，不留悬挂句柄。
- **显式依赖注入**：服务通过 `static inject = [...]` 声明依赖，内核仅在所需上游服务就绪后启动对应 fiber，并在上游停止时优雅级联卸载下游。
