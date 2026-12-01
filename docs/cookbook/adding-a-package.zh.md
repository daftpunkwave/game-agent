# 新增工作区包

[English](adding-a-package.md) | 中文

每个工作区包均位于 `packages/<group>/<name>`、包名为 `@game-agent/<name>`，作为复合 TypeScript 工程从 `src/` 编译到 `lib/`，并附带配对的中英双语文档。

## 1. 确定包分组与依赖方向

在 [`packages/README.zh.md`](../../packages/README.zh.md) 中选择一个分层规则允许目标依赖的包分组：

- 协议与传输包（`protocol`、`transport`）不得直接导入认知包、kernel（插件内核）包或模型厂商 SDK。
- 认知包（cognition package：`behavior-tree`、`decision`、`agent-runtime`）严禁导入 Node.js I/O 模块（`node:fs`、`node:net`、`node:http`、`node:child_process` 等），所有外部能力必须通过显式端口（port）注入。
- 所有跨包导入必须经过 `package.json` 声明的 `exports` 入口，且整个依赖图必须无环。

## 2. 创建 `package.json`、`tsconfig.json` 与 `src/`

创建符合工作区约定的 `packages/<group>/<name>/package.json`（为 `@game-agent/source`、`types` 与 `default` 声明三目标 `exports`）：

```json
{
  "name": "@game-agent/example-pkg",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "license": "Apache-2.0",
  "exports": {
    ".": {
      "@game-agent/source": "./src/index.ts",
      "types": "./lib/index.d.ts",
      "default": "./lib/index.js"
    }
  },
  "dependencies": {
    "@game-agent/contracts": "workspace:*"
  }
}
```

确保 `src/` 下每个 `.ts` 文件开头都包含带有 `Responsibilities:`、`Contracts:` 与 `Constraints:` 的文件头注释（`pnpm check:headers`），相对导入使用显式 `.ts` 扩展名，且源码中不保留 `console.log`、`debugger`、`TODO`、`FIXME`、`XXX` 或 `HACK`。

## 3. 生成工程引用并检查依赖声明

创建 `package.json` 或增删任何工作区依赖及第三方依赖后，运行以下命令同步生成文件：

```sh
pnpm sync:projects
```

若引入了经批准的第三方运行时依赖，还需更新 `THIRD_PARTY_NOTICES.md`：

```sh
pnpm sync:notices
```

## 4. 编写双语文档并更新分组索引

1. 在 `packages/<group>/<name>/` 中创建 `README.md` 与 `README.zh.md`，按 [`packages/AGENTS.md`](../../packages/AGENTS.md) 选用 `kind: "package-library"`、`kind: "package-reference"` 或 `kind: "package-bundle"`。
2. 将新包条目加入 `packages/<group>/README.md` 与 `packages/<group>/README.zh.md`。
3. 若新包为不含 kernel 插件入口的纯库包，按需将其路径加入 [`scripts/verify-doc-standard.ts`](../../scripts/verify-doc-standard.ts) 中的 `PACKAGE_LIBRARIES`。
4. 为改动的文档生成或更新 `.i18n.yaml` 伴随记录（sidecar record）：

```sh
pnpm run verify:translation-pairing --write packages/<group>/<name>/README.md packages/<group>/README.md
```

## 5. 运行全部仓库门禁

开发迭代期间先运行针对性测试，提交审查前执行完整门禁检查：

```sh
pnpm test
pnpm check:docs
pnpm check
```
