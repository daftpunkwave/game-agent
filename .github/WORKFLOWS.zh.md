# GitHub 自动化配置（`.github/`）

[English](WORKFLOWS.md) | 中文

本目录负责 CI 触发规则、原生认证审批、结果复用及必需检查契约。检查命令与文件职责见 [scripts/README.md](../scripts/README.zh.md)。

## 工作流

| 文件 | 检查项 | 触发时机与职责 |
|---|---|---|
| [`workflows/check.yml`](workflows/check.yml) | `plan`、`static`、`source (linux)`、`approve-certification`、`verify (linux)`、`verify (windows)`、`certification`、`check (ubuntu-latest)` | PR 创建、重新打开、新提交和转为可审查：按影响运行快检，再执行获批的平台认证；手动运行采用全量范围。 |
| [`workflows/pull-request.yml`](workflows/pull-request.yml) | `conventions` | PR 创建、编辑、重新打开、同步：校验提交与 PR 的语言和格式规范。 |
| [`workflows/repo-hygiene.yml`](workflows/repo-hygiene.yml) | `hygiene` | PR 更新与手动运行：检查空白、冲突标记和追踪的凭据文件。 |
| [`workflows/dependencies.yml`](workflows/dependencies.yml) | `dependency-review` | PR 更新：检查新增依赖的漏洞与许可。 |
| [`workflows/main-check.yml`](workflows/main-check.yml) | `receipt`、`final-smoke` | 推送到 main：接收匹配的成功 PR 凭据，在运行时输入变化时执行短编译模拟，不重复全量验证。 |

### 必需门禁与执行顺序

现有必需名称保持为 `hygiene`、`conventions`、`dependency-review` 和 `check (ubuntu-latest)`。后者只汇总结果，不再次执行检查：它等待 `plan`、`static`、`source (linux)` 和 `certification`。因此，即使仓库所有者尚未把 `certification` 添加为独立的必需上下文，认证仍然阻止未验证的合并。无需修改规则集即可保持保护。分支必须与 main 同步，并通过 squash 合并。

静态失败会阻止源码测试，快检失败会阻止认证。编译矩阵、加载器／HMR、shell／终端、子进程和 PTC 运行时套件归入重型源码集成，而非每次 push 的快速反馈。每个选定平台只有一个 `verify` 作业，编译冒烟、源码集成、产物 E2E 共用一次安装和构建。Windows 快速源码检查与 Linux 一样，在创建 `lib/` 前执行，避免自动源码／编译启动选择污染源码验证。快速源码车道遇到首个失败即停止，再决定是否执行昂贵步骤。矩阵只包含适用平台。浏览器 TSX 用例保留 DOM setup，依赖生成绑定时在集成车道执行；编译凭据也包含应用的 `dist/` 产物。纯文档变更无需运行时认证；必需用例被跳过不能算作凭据。新 push 取消过时的 PR 运行；main 按提交标识设置并发组，不取消已有运行。重试同一提交时应重新运行全部工作流作业：产物由当前尝试替换，混合当前运行的不同尝试不能满足认证。Gzip 产物归档上传时不再重复 ZIP 压缩。草稿转为可审查时刷新全部必需工作流上下文；普通标题／正文编辑仍仅重跑 conventions。

### 原生审批

启用认证前，在仓库设置中创建 `ci-heavy` 环境，配置 Required reviewers，仅允许指定维护者批准。维护者需要批准自己 push 触发的运行时，不启用 Prevent self-review。此环境不要存放应用或模型密钥。计划作业检查审批者确实存在；由工作流自动创建但未受保护的环境无法通过该前置检查。

`approve-certification` 作业引用 `ci-heavy`，但不创建部署记录。快检通过后打开工作流运行页，依次选择 Review deployments 和 Approve and deploy。批准仅放行当前不可变运行，不授权后续 push。获批作业仍必须通过测试；批准从不代表允许合并。私有仓库的环境审批能力取决于 GitHub 套餐。

### 输入匹配复用与 main 验收

计划使用整个 PR 的差异，包括删除、重命名输入，以及基线和当前包图。成功凭据绑定检查策略、运行时资源、套件范围、平台和编译归档摘要。仓库脚本通过规范化绝对路径执行已安装的 Git、tar 与 GitHub CLI；相对 PATH 条目、检出目录中的工具、依赖及其符号链接目标不能替换这些工具。复用仅限同一 PR 的完整成功运行，且 API 作业结论覆盖必需车道。失败、取消、缺失、过期或不匹配的凭据不可复用。源码和测试输入变化使复用失效；纯文档后续提交可以保留匹配的运行时凭据。

main 验收要求成功 PR 运行的受检 Git 树与 squash 结果一致，且运行时与策略输入仍匹配。工作流 API 可能省略已关闭 PR 的关联，因此验收将已合并 PR 的精确 head SHA 和分支绑定到运行，并通过 PR API 验证目标仓库、`main` 基线和 squash 提交。恢复经摘要校验的产物前，先检查真实作业结论。main 不重复全量构建或测试。`final-smoke` 启动编译后的 CLI，两次执行固定的一小时模拟，验证可见字段、接受意图、确定性输出和自然退出。凭据缺失或不匹配时 `receipt` 失败，要求显式补验，不静默启动昂贵的回退运行。

### Codacy 覆盖率

覆盖率是可选检查，不在每次 PR push 时采集。更新 main 基线时，手动在 main 上运行 `check`，启用 `coverage`，再批准全量认证。该运行的 `authorized-coverage-upload` 作业上传完整 Linux 报告；普通 main push 不采集也不发布覆盖率。不把增量、过期或来自 PR 的报告当作当前完整覆盖率发布。上传前配置仓库密钥 `CODACY_PROJECT_TOKEN`，仅受保护 main 的上传作业接收该密钥。

本地运行 `pnpm test --coverage`，或通过 `pnpm test:codacy-coverage` 验证覆盖率开关和离线上传保护。[.codacy.yml](../.codacy.yml) 负责静态分析排除项；[vitest.config.ts](../vitest.config.ts) 负责 LCOV 源码范围。

## 模板与策略

- [`PULL_REQUEST_TEMPLATE/pull_request_template.md`](PULL_REQUEST_TEMPLATE/pull_request_template.md)：官方 PR 正文结构和自查清单。
- [`ISSUE_TEMPLATE/general-issue.md`](ISSUE_TEMPLATE/general-issue.md)：标准问题报告。
- [`dependency-review-config.yml`](dependency-review-config.yml)：依赖审查和 notices 共用的许可白名单。
