# Agent Instructions & Skills (`.agents/`)

English | [中文](README.zh.md)

This directory holds the repository's specialized engineering rules and reusable agent skills, subordinate to root [AGENTS.md](../AGENTS.md).

## Structure

| Subdirectory | Purpose | Documentation |
|---|---|---|
| `rules/` | Mandatory engineering specifications covering architecture, naming/headers, git lifecycle, issue workflow, coding and review criteria, quality gates, and testing | [`.agents/rules/README.md`](rules/README.md) |
| `skills/` | Reusable agent workflows for documentation and code review | [`doc-writing`](skills/doc-writing/SKILL.md), [`wave-review`](skills/wave-review/SKILL.md) |

All files inside `rules/` and `skills/` are agent instructions maintained in English only and are listed as explicit exclusions in [`scripts/translation-pairing.manifest.json`](../scripts/translation-pairing.manifest.json).
