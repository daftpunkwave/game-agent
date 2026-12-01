---
description: "TypeScript AST 分析器、无编译器依赖 TypeGraph 模型以及生成 ./typert 与 ./remote 产物的静态发射器。"
kind: "package-library"
---

# @game-agent/typert-generator

[English](README.md) | 中文

## 概述

`@game-agent/typert-generator` 从源码分析 TypeScript 工作区包，并在编译前生成包内 Typert 反射元数据、Zod schema、工具 JSON Schema 投影与强类型 `@Remote` 客户端绑定。执行 `pnpm build` 时，`scripts/generate-typert.ts` 调用 `WorkspaceTypertGenerator` 为声明了 `./typert` 导出的包生成 `lib/typert.host.{js,d.ts}`（包含 Remote 方法时同时生成 `lib/typert.remote-client.{js,d.ts,d.ts.map}`）。提取与发射通过无编译器依赖的 `TypeGraph` 隔离；若分析程序加载了编译产物 `lib/` 而非源码，将在校验阶段报错失败。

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

在构建脚本或生成器测试中导入 `@game-agent/typert-generator`，用于扫描工作区包、提取 `WorkspaceModel` 图或写出 `lib/typert.*` 产物。

### 何时使用

`scripts/generate-typert.ts` 与 Typert 工具链测试直接调用 `@game-agent/typert-generator`，因为它依赖 `typescript` 编译器 API；运行时 kernel（插件内核）插件与浏览器客户端绝不依赖本包，而是消费生成产物或 `@game-agent/typert-protocol`。

### 入口与调用

使用 [`src/index.ts`](src/index.ts) 导出的 `WorkspaceTypertGenerator` 与 `writeWorkspaceArtifacts` 对工作区根目录执行发现与生成：

```ts
import { WorkspaceTypertGenerator, writeWorkspaceArtifacts } from '@game-agent/typert-generator'

const generator = new WorkspaceTypertGenerator(process.cwd(), {
  hostConfig: 'tsconfig.json',
  rejectBuildOutputs: true,
  checkPackageFiles: false,
})
const artifacts = generator.generateContributors(['host'])
writeWorkspaceArtifacts(process.cwd(), artifacts)
```

导出配置非法、缺少注解、工作区导入无法解析或误读 `lib/` 会抛出 `TypertAnalysisError`；不可无损表达的工具 schema 投影抛出 `ToolSchemaError`（在生成的编解码器上记录为 `jsonSchemaError`）；发射或图谱不一致会抛出 `TypertEmitError` 或 `TypeGraphRenderError`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明将 TypeScript 类型提取与模型驱动发射解耦的两段式流水线；构建入口用法见[使用本包](#use-this-package)。

### 设计思路

`WorkspaceAnalyzer` 读取 `tsconfig.host.json` / `tsconfig.client.json` 聚合工程引用（除索引源码声明外跳过 `vendor` 与 `packages/kernel`），在开启保护时通过 `findBuildOutputLoads` 与 `findUnresolvedWorkspaceImports` 确保干净树与已编译树的分析结果一致，并提取出无编译器节点的 `WorkspaceModel` 与 `TypeGraph`（`src/model.ts`）。`TypeGraphRenderer` 在不接触 `ts.Node` 或 `ts.Type` 的前提下遍历图谱，`FaceModelEmitter` 负责输出 JS/DTS 模块、指向宿主源码行的 VLQ source map（`@jridgewell/gen-mapping`），以及经 `projectToolSchema`（`src/tool-schema.ts`）转换的无损 JSON Schema 工具投影。`WorkspaceTypertGenerator` 校验每个贡献包的 `./typert` / `./remote` 导出声明，`writePackageArtifacts` 将文件写入 `<packageDir>/lib/`，并在包移除 Remote 方法后自动清理残留的 `typert.remote-client.*` 文件。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公开导出分析器、发射器、渲染器、工作区生成器与模型类型 |
| [`src/workspace.ts`](src/workspace.ts) | `WorkspaceTypertGenerator`、`findWorkspaceRoot`、`hasTypertExport` 与 `exports` 校验 |
| [`src/analyzer.ts`](src/analyzer.ts) | `WorkspaceAnalyzer`、`WorkspaceCaches`、`TypertAnalysisError` 与 AST/类型检查提取 |
| [`src/build-output-guard.ts`](src/build-output-guard.ts) | `findBuildOutputLoads` 与 `findUnresolvedWorkspaceImports` 纯源码依赖守卫 |
| [`src/model.ts`](src/model.ts) | 无编译器依赖的 `WorkspaceModel`、`FaceModel`、`TypeGraph` 与 `childTypeNodeIds` |
| [`src/renderer.ts`](src/renderer.ts) | `TypeGraphRenderer` 与 `TypeGraphRenderError` |
| [`src/emitter.ts`](src/emitter.ts) | `FaceModelEmitter`、`TypertEmitError` 与 JS/DTS/sourcemap 发射器 |
| [`src/tool-schema.ts`](src/tool-schema.ts) | 面向 `@game-agent/tools` 子集的 `projectToolSchema` 与 `ToolSchemaError` |
| [`src/artifact-files.ts`](src/artifact-files.ts) | 向 `<packageDir>/lib/` 写入产物的 `writePackageArtifacts` 与 `writeWorkspaceArtifacts` |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [typert/ 包分组](../README.zh.md) — Typert 协议、生成器、注册表与加载器总览。
- [开发指南](../../../docs/development.zh.md) — `pnpm build` 中先于 `tsc -b` 执行 `pnpm generate:typert` 的构建链路。
- [@game-agent/typert-protocol](../protocol/README.zh.md) — 生成给 `./remote` 消费方使用的运行时协议契约。
- [@game-agent/typert-loader](../loader/README.zh.md) — 在运行时挂载生成 `./typert` 清单的宿主加载器。

-----

<a id="model-experience"></a>
## 模型体验

间接影响，通过构建期代码生成实现：`@game-agent/typert-generator` 为生成编解码器内嵌无损 JSON Schema 投影（`projectToolSchema`），供消费方工具在需要时透传给模型，而本包自身不注册任何工具或提示词。

#### KV Cache 影响

本构建期库从不在 agent loop（智能体循环）中运行或修改线上请求，但确定性的 `jsonSchema` 生成输出能确保基于 Remote 描述符的工具定义跨构建版本保持稳定，有利于缓存命中。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

基于当前源码与测试验证的限制如下：

- `projectToolSchema` 遇到递归非 `JsonValue` 类型、`bigint`、泛型引用、未展开的 `extends` 继承、动态计算键或缺少字面量判别字段的重叠联合类型时，会抛出 `ToolSchemaError`（使该编解码器不带 `jsonSchema`）。
- `writePackageArtifacts` 在 `<packageDir>/lib/` 下逐个写入产物，若写入中途发生 I/O 失败，先写完的产物会保留新内容而后续文件保持原状。
- 启用 `rejectBuildOutputs: true` 时要求所有工作区依赖必须解析到 TypeScript 源码，任何解析到已编译 `lib/` 输出的程序都会被拒绝。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
