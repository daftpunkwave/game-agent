# Kernel 入门指南

[English](kernel-primer.md) | 中文

`@game-agent/kernel` 包分组实现了 **game-agent** 仓库内置的插件微内核、依赖注入、配置 schema、YAML 加载器、配置文件包含／补丁、分组隔离、定时器、日志输出与热模块替换（HMR）。编写新的 kernel（插件内核）插件或 profile 补丁前，请先阅读本指南。

## Context、插件与 fiber

每个插件都在各自独立的 `Fiber` 内针对一个 `Context` 运行；`Fiber` 负责追踪其子插件、事件监听器、定时器以及通过 `ctx.effect()` 注册的清理回调。当一个 fiber 停止或重载时，kernel 会自动对所有已注册资源执行 dispose（资源释放）。

kernel 支持两种插件写法：

- **函数式插件**：导出 `name`、可选 `inject`（声明必需／可选 `ctx` 服务键的数组或对象）、可选 `Config`（`Schema`）与 `apply(ctx, config)` 函数，不提供默认导出。
- **服务类插件**：继承 `@game-agent/kernel` 的 `Service`，调用 `super(ctx, 'serviceKey')`，通过 `declare module '@game-agent/kernel' { interface Context { serviceKey: MyService } }` 扩展上下文类型，并默认导出该服务类（或由显式编程装配路径导出）。

## 服务、依赖注入与事件总线

- 在 `inject`（函数式插件）或 `@Inject('serviceKey')`（服务类）中声明必需服务依赖，使 kernel 在所有前置提供方激活后再启动当前插件。
- 读取可选服务时应使用 `ctx.get('serviceKey')`，不要直接访问 `ctx.serviceKey`。
- 在 `declare module '@game-agent/kernel' { interface Events { ... } }` 中扩展类型化事件，并使用 `ctx.on(eventName, handler)` 订阅事件，将生命周期自动绑定到当前 fiber。瀑布式事件（waterfall）回调会收到 `next()` 参数；除非刻意短路截断链路，否则必须调用 `next()` 将调用链向下传递。

## Schema 与 Loader 配置

- [`@game-agent/schema`](../packages/kernel/schema/README.zh.md) 为插件 `Config` 对象提供校验、默认值、字段描述、联合类型与 volatile 标记支持。
- [`@game-agent/kernel-loader`](../packages/kernel/loader/README.zh.md) 读取树形配置项列表（`EntryTree`），并在需要时通过 [`@game-agent/kernel-group`](../packages/kernel/group/README.zh.md) 创建隔离作用域。
- [`@game-agent/kernel-include`](../packages/kernel/include/README.zh.md) 加载 YAML/JSON 入口树与补丁文件，支持在插件 `config` 与 `disabled` 字段中使用 `!!js` 表达式标量，在加载时针对所属条目的 `ctx` 求值。
- [`@game-agent/kernel-hmr`](../packages/kernel/hmr/README.zh.md) 在开发期间支持局部模块与配置树的热重载，无需重启整个进程。
