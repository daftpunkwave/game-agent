---
description: "typert 包分组：独立于编译器的 Remote 协议、AST 产物生成器、运行时注册表与自动加载集成。"
kind: "package-group"
---

# `typert/` — 类型反射与 Remote 协议体系

[English](README.md) | 中文

## 概述

`typert/` 包分组为 **game-agent** 提供构建期 TypeScript 类型反射、Zod schema 生成以及 `@Remote` RPC 元数据体系。`@game-agent/typert-protocol` 定义供宿主服务与前端客户端共用的装饰器与协议契约，`@game-agent/typert-generator` 在 `pnpm build` 期间分析源码并产出 `./typert` 与 `./remote` 产物；运行时由 `@game-agent/typert-registry` 托管 `ctx.typert` 注册表，再由 `@game-agent/typert-loader` 自动加载已挂载插件的清单。

## 目录

- [包含的包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包含的包

`packages/typert/` 将构建期静态分析与轻量级运行时契约、kernel（插件内核）注册机制清晰拆开：

| 包目录 | 类型 | 职责 |
|---|---|---|
| [`protocol/`](protocol/README.zh.md) | `package-library` | `@Remote`/`@RemoteScope` 装饰器、`TypertRemoteService`、`RemoteError`、JSON 安全校验与 `ctx.typert`/`ctx.invocation` 类型 |
| [`generator/`](generator/README.zh.md) | `package-library` | `WorkspaceAnalyzer`、`TypeGraph` 渲染器、`FaceModelEmitter`、`projectToolSchema` 与 `WorkspaceTypertGenerator` |
| [`registry/`](registry/README.zh.md) | `package-reference` | `ctx.typert`（`TypertRegistry`）服务，管理 schema、包反射模型、调用描述符、查找表、上下文与资源声明 |
| [`loader/`](loader/README.zh.md) | `package-reference` | `typert-loader` 插件，监听 `ctx.loader` 条目与显式 `packages` 自动注册宿主 `./typert` 清单 |

<a id="related-documentation"></a>
## 相关文档

- [API、SDK 与引导子系统](../../docs/subsystems/api-and-sdk.zh.md) — Typert 如何支撑远程网关、BFF 控制器与客户端调用绑定。
- [开发指南](../../docs/development.zh.md) — 在组合工程编译前执行 `pnpm generate:typert` 的构建顺序说明。
- [@game-agent/api-remote-gateway](../api/remote-gateway/README.zh.md) — 消费 `ctx.typert` 描述符与资源的宿主 RPC 网关。

<a id="dev-note"></a>
## 开发备注

无。
