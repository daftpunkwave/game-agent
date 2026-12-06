# 双语文档规范

[English](README.md) | 中文

**game-agent** 的文档以英文和简体中文双语维护，让人类贡献者、运维人员（operator）与编码 agent（智能体）都能在任一语言中准确阅读每份指南、子系统参考、目录索引与包约定。本文档定义配对约定、一致性记录、门禁校验、适用范围与排除清单；[translation-rules.zh.md](translation-rules.zh.md) 定义翻译与排版规则；[terminology.md](terminology.md) 为术语真源。

## 配对约定

- **中英双语具有同等权威。** 任一侧都可以先撰写，但同一变更内必须同步更新对侧文件，确保两侧始终表达相同的约定、前置条件与限制。
- **一组配对由三个同级文件组成。** 每篇纳入范围的文档都在同一目录下保留英文原文 `foo.md`、简体中文对侧文件 `foo.zh.md` 与一致性记录 `foo.i18n.yaml`。
- **按分节索引的一致性记录。** `foo.i18n.yaml` 为每个包含语言特定内容的标题分节记录一条哈希项（`/` 表示首个标题之前的前言正文，重复标题路径使用 `~2`、`~3` 等后缀）。每条记录包含该分节除围栏代码块之外各顶级块的 16 位十六进制 SHA-256 前缀（`en` 与 `zh`）。确认一致后，运行 `pnpm run verify:translation-pairing --write <pair>`（全量更新使用 `--write --all`）重新写入记录。
- **语言切换行。** 每篇已配对英文文档紧接在 H1 标题后的首个非空段落必须写 `English | [中文](<name>.zh.md)`，中文对侧文件则在相同位置写 `[English](<name>.md) | 中文`。
- **结构一致。** 配对双侧在 frontmatter 键顺序、标题层级与顺序、列表类型与条目数、表格行列数、逐字节一致的围栏代码块以及语义链接目标上必须一一对应。指向双语语料内文档的相对链接在英文侧使用 `.md`，在中文侧使用 `.zh.md`。两侧均须遵守单物理行段落规则（`pnpm run verify:md-wrap`）并通过相对链接与锚点校验（`pnpm run verify:md-links`）。

## 门禁：verify-translation-pairing

`pnpm run verify:translation-pairing`（已集成在 `pnpm check:docs` 与 `pnpm check` 中）机械检查以下规则：

1. 每篇纳入范围的英文文档都有对应的 `.zh.md` 对侧文件与 `.i18n.yaml` 伴随记录。
2. 每个已存在的 `.zh.md` 或 `.i18n.yaml` 都属于完整有效的三件套（不存在遗留译文或孤立记录）。
3. 两侧文件在 H1 标题下方都保留了规范的语言切换行。
4. 两侧的结构签名（标题、列表、表格、逐字代码块、语义相对链接）相互匹配，且计算得到的分节哈希与 `.i18n.yaml` 记录一致。
5. 列在 [scripts/translation-pairing.manifest.json](../../scripts/translation-pairing.manifest.json) 的 `excluded` 中的文件不得存在 `.zh.md` 或 `.i18n.yaml`。

运行 `pnpm run verify:translation-pairing --list` 可查看全仓配对状态；迭代期间也可以传入具体路径（如 `pnpm run verify:translation-pairing docs/architecture.md`）做定向校验。

## 适用范围与排除清单

**纳入范围**：

- 根目录面向人类读者的项目文档：`README.md`、`CONTRIBUTING.md` 与 `SECURITY.md`。
- `packages/`、`apps/`、`examples/`、`scripts/`、`.github/`、`.agents/`（下述明确排除项除外）与 `docs/` 下的所有 `README.md`，以及 `.github/WORKFLOWS.md`。
- `docs/` 下除明确排除项之外的所有手写 Markdown 文档。

**排除清单**（仅英文或本身即双语构造；不配对 `.zh.md` 与 `.i18n.yaml`）：

- `AGENTS.md`、`CLAUDE.md`、`docs/AGENTS.md`、`packages/AGENTS.md`、`.agents/rules/**`、`.agents/skills/**`——仅以英文维护的 agent 执行指令、检查清单与模板。
- `CODE_OF_CONDUCT.md`——按原样保留英文的上游 Contributor Covenant 文本。
- `THIRD_PARTY_NOTICES.md`——由 `pnpm check:notices` 机器校验的第三方依赖许可表。
- `docs/i18n/terminology.md` 与 `docs/i18n/style-samples.md`——本身即采用中英双语构造的参考表。
