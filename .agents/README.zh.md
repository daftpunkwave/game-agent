# Agent 规范与技能目录（`.agents/`）

[English](README.md) | 中文

本目录存放仓库的专项工程规范与可复用 agent（智能体）技能，隶属于根目录 [AGENTS.md](../AGENTS.md)。

## 目录结构

| 子目录 | 用途 | 入口文档 |
|---|---|---|
| `rules/` | 强制工程规范，涵盖架构原则、命名与文件头、Git 生命周期、Issue 工作流、编码与审查标准、质量门禁与测试标准 | [`.agents/rules/README.md`](rules/README.md) |
| `skills/` | 可复用的文档写作与代码审查 agent 工作流 | [`doc-writing`](skills/doc-writing/SKILL.md)、[`wave-review`](skills/wave-review/SKILL.md) |

`rules/` 与 `skills/` 下的全部文件均属于仅英文维护的 agent 执行指令，并在 [`scripts/translation-pairing.manifest.json`](../scripts/translation-pairing.manifest.json) 中显式排除出双语配对检查。
