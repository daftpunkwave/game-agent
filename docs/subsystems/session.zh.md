# 会话与上下文子系统

[English](session.md) | 中文

会话与上下文子系统围绕 [`@game-agent/session`](../../packages/core/session/README.zh.md) 的仅追加事件日志，串联起持久化存储、增量投影索引、上下文压缩（compaction）、长期目标、定时任务与用户交互能力。

## 持久化、格式迁移与检索

| 包族 | 核心包 | 职责 |
|---|---|---|
| 格式与版本迁移（`packages/session/`） | [`session-format`](../../packages/session/session-format/README.zh.md)、[`session-format-catalog`](../../packages/session/session-format-catalog/README.zh.md)、`session-format-v0-to-v1`..`v3-to-v4` | 纯流式编解码器与 `v0` 至 `v4` 相邻发布版本间的增量会话格式迁移 |
| 持久化与投影缓存（`packages/session/`） | [`session-persistence`](../../packages/session/session-persistence/README.zh.md)、`session-persistence-jsonl`、`session-persistence-sqlite`、[`session-checkpoint-policy`](../../packages/session/session-checkpoint-policy/README.zh.md)、[`session-projection`](../../packages/session/session-projection/README.zh.md)、[`session-projection-cache`](../../packages/session/session-projection-cache/README.zh.md) | JSONL/SQLite 持久层 seam、模型请求与工具副作用前的语义检查点，以及 `sessionStats`/`sessionTitle`/`turnOutline` 投影缓存 |
| 运行事件与引用（`packages/session/`） | [`session-run-events`](../../packages/session/session-run-events/README.zh.md)、[`message-quotes`](../../packages/session/message-quotes/README.zh.md) | 把已提交会话事件纯函数式投影为供 headless `--json` 与远程客户端共用的有界运行事件词汇，以及选区引用控件与引用块渲染 |
| 工作目录与检索（`packages/session/`、`packages/session-query/`） | [`working-directory`](../../packages/session/working-directory/README.zh.md)、[`session-query`](../../packages/session-query/session-query/README.zh.md)、`session-query-sqlite`、`tool-session-list` | 会话作用域工作目录访问控制与基于 SQLite FTS5 的全文历史检索 |

## 上下文组装、压缩与交互扩展

| 包分组 | 包含的包 | 职责 |
|---|---|---|
| [`compaction`](../../packages/compaction/README.zh.md) | `compaction`、`compaction-basic`、`compaction-image-offload`、`compaction-tool-result-pruner`、`command-compact` | 通过图片卸载、旧工具结果裁剪及自动/手动摘要缓解上下文长度压力 |
| [`context`](../../packages/context/README.zh.md)、[`skill`](../../packages/skill/README.zh.md) | `agent-instructions`、`file-reference`、`file-reference-local`、`session-reference`、`time-context`、`skill`、`skill-filesystem`、`tool-skill` | 注入仓库指令（`AGENTS.md`）、文件与会话引用、当前日期上下文以及分层技能发现与加载 |
| [`preset`](../../packages/preset/README.zh.md) | `agent-preset`、`agent-preset-registry`、`persona` | 命名 agent 预设注册表与人格设定插件 |
| [`goal`](../../packages/goal/README.zh.md)、[`schedule`](../../packages/schedule/README.zh.md)、[`todo`](../../packages/todo/README.zh.md) | `goal`、`goal-round-driver`、`command-goal`、`tool-goal`、`schedule`、`tool-schedule`、`tool-todo` | 多轮自主目标驱动循环、定时调度及待办清单工具 |
| [`interaction`](../../packages/interaction/README.zh.md)、[`feedback`](../../packages/feedback/README.zh.md)、[`attachment`](../../packages/attachment/README.zh.md) | `user-approval`、`user-questions`、`tool-ask-user`、`permission-presets`、`action-cards`、`commands`、`message-feedback`、`command-feedback`、`attachment`、`attachment-local` | 用户审批、澄清问答、动作卡片、斜杠命令、消息反馈与本地附件管理 |
