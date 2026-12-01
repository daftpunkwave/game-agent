# game-agent 文档中心（`docs/`）

[English](README.md) | 中文

本目录是 **game-agent** 的跨模块文档中心。各包的 API、配置与限制约定存放在源码同级目录下，索引见 [`packages/README.zh.md`](../packages/README.zh.md)；本目录树则负责跨层架构、贡献者工作流、测试策略、子系统参考、实操手册（cookbook）、用户指南与双语规范。

## 文档索引

| 文档／目录 | 面向读者 | 用途 |
|---|---|---|
| [架构文档](architecture.zh.md) | 贡献者与 agent（智能体） | 无头游戏客户端架构、单一入站／出站网关、意图账本、行为树（behavior tree）、有界决策、kernel（插件内核）组合、集群（fleet）与追踪系统 |
| [开发指南](development.zh.md) | 贡献者 | 环境前置条件、工作区安装、TypeScript 复合项目结构、Typert 生成、日常命令与 CI（持续集成）概览 |
| [测试策略](testing.zh.md) | 贡献者与 agent | Vitest 源码条件解析、VM 模块车道与平台隔离、确定性端口、模拟测试与冒烟校验 |
| [术语词汇表](glossary.zh.md) | 所有读者 | 跨模块领域概念与运行时核心词汇的权威定义 |
| [Kernel 入门指南](kernel-primer.zh.md) | 插件作者 | 服务注册、`Context`、类型化 `Events`、`effect` 生命周期、`Schema`、`loader`、`include`、`!!js` 与 HMR（热模块替换） |
| [用户指南](user/README.zh.md) | 玩家与运维人员（operator） | 校验行为树、运行模拟、接入 MCP 游戏、管理集群与启动 profile 的实操指引 |
| [实操手册](cookbook/README.zh.md) | 贡献者 | 新增工作区包、游戏传输适配器、编写行为树与新增模型工具的分步指南 |
| [子系统参考](subsystems/README.zh.md) | 维护者与集成方 | 各领域子系统的详细参考页（`protocol`、`behavior-tree`、`decision`、`transport`、`fleet`、`telemetry`、`kernel`、`core`、`session`、`llm`、`execution-and-sandbox`、`api-and-sdk`） |
| [双语文档规范（i18n）](i18n/README.zh.md) | 贡献者与 agent | 三件套配对约定（`*.md`、`*.zh.md`、`*.i18n.yaml`）、[翻译规则](i18n/translation-rules.zh.md)、[术语表](i18n/terminology.md)与[语体样例](i18n/style-samples.md) |
| [文档写作标准](AGENTS.md) | agent 与维护者 | 文档层次结构、单一事实归属分类、写作规则与字数预算门禁 |
