---
description: "Web Session 日志 ZIP 下载与 Markdown 复制：认证 Host 路由、完整已提交历史、浏览器管理的目标位置与剪贴板反馈。"
kind: "package-reference"
---

# @game-agent/session-log-export

[English](README.md) | 中文

## 概述

通过 Web 界面将完整的 Session 历史导出为 ZIP 归档或可读的 Markdown 记录。Session Header 菜单提供下载与复制操作，`/export` 也会启动同样的下载。ZIP 包含子 Session 与引用的附件，Markdown 只复制选中的 Session 及其继承历史。认证 Host 路由准备这两种输出，不启动 Agent 或模型轮次。目标位置与剪贴板由浏览器管理。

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

在 Web 组合中挂载本包，即可在现有 Session Header 菜单中添加“复制会话为 Markdown”与“下载 Session 日志”。`/export` 也会在确认该命令的浏览器中启动下载；`/export <path>` 返回错误，不会写入 Host 文件。

### 何时选择

需要完整的、由用户主动请求的 Session 导出时选择本包。ZIP 下载需要 Session 查询、持久化和附件服务；活动 Session 存储可选，用于在读取每份活动日志前提供 flush 屏障。Markdown 复制需要 Session 查询，并可选读取持久化元数据中的选定产物路径。两种操作都不启动 Agent、不保留 Session，也不发起模型请求。

### 最小配置

将以下行与 Connection 和用户命令注册表一起挂载。Client 清单请求 locale、命令 UI、右键菜单、conversation、layout 与 renderer 模块；layout 拥有根 overlay 插槽。

```yaml
- id: session-log-download
  name: '@game-agent/session-log-export'
```

[`src/index.ts`](src/index.ts) 定义配置边界。

| 字段 | 默认值 | 含义 |
|---|---|---|
| `compressionLevel` | `6` | 每个 ZIP 条目的整数 DEFLATE 级别，范围为 0 到 9；压缩使用 MIT 许可的 `fflate`。 |

### ZIP 下载

浏览器先发起文档相对的 `HEAD api/session.export?sessionId=<id>&includeDescendants=true`，再将同一路由交给下载管理器，文件名为 `game-agent-session-<id>.zip`。Host 注册 `GET` 和 `HEAD /api/session.export`；`HEAD` 返回准备状态与响应头，不含响应体。省略 `includeDescendants` 或设置为 `false` 时，只导出根日志及其附件。

每份日志都是从持久化读句柄生成的规范 JSONL：根日志按当前格式代数命名为 `session.vN.jsonl`，子日志使用 `subagents/<id>/session.vN.jsonl`。共享图片在 `media/<digest-or-escaped-id>.<ext>` 下只出现一次；流式文件使用 `files/<digest-prefix>/<digest>/<name>`。缺失或无效的附件引用记录在 `attachments-missing.txt`；完整性及其他读取错误会使流失败。未知事件载荷保留在日志中，但不会触发附件读取。

匹配 `sha256:<64 lowercase hexadecimal characters>` 的图片 ID 只将摘要写入文件名。其他 ID 保留 ASCII 字母、数字、`_` 和 `-`；其余每个 UTF-16 码元（包括 `~`）转为 `~hhhh`，其中 `hhhh` 是四位小写十六进制数字。裸的 64 位小写十六进制 ID 或 Windows 设备名还会转义首个码元，避免与摘要冲突或生成保留文件名。此映射无需清单即可逆向恢复；日志与附件存储读取仍保留完整原始 ID，去重也仍以该 ID 为键。

控制器为同一 Session 共用一项待完成下载。不同 Session 可并行下载，根弹窗按发起顺序显示一个未关闭条目。关闭弹窗不会取消下载，也不会在操作结束时重新打开。切换当前显示的 Session 不会移除弹窗。插件释放会中止并等待预检，但已经交给浏览器的下载仍由浏览器管理。

### Markdown 复制

认证 `GET`/`HEAD /api/session.markdown?sessionId=<id>` 路由读取一份完整、优先使用活动会话的已提交日志。最新标题与正文来自同一快照；可选持久化元数据在围栏 `Session file:` 块中添加选定产物的精确路径。人类消息使用引用块，最终 assistant 回复保留 Markdown，之前的 assistant 说明和工具活动折叠到 `<details>` 区段。压缩替换不会删除较早的已提交历史，继承历史只出现一次。

推理、system 与 developer 消息、注入的非人类上下文、请求记录和运行时事件会被省略。图片与文件变为可读标签，不复制附件字节。纯导出函数 `formatSessionMarkdown(events, sourcePath?)` 提供相同转换，不访问存储或启动插件；它保留输入事件，处理未完成轮次与代码围栏，并以恰好一个换行结束记录。末尾换行裁剪和起始围栏识别使用线性扫描，避免长消息文本触发正则表达式的反复回溯。

一次复制操作独占浏览器范围的剪贴板；第二个请求加入第一次捕获的 Session。支持时，以 Promise 提供数据的 `ClipboardItem` 写入在点击期间启动，以便 Host 准备文本时仍保留用户激活状态。其他浏览器在准备完成后使用共享剪贴板助手。独立的根提示分别报告成功、准备失败或剪贴板拒绝。八种语言词典均保留。可选反馈 UI 挂载时，单独菜单行仍可打开已有 Session 反馈表单；打开表单不会提交反馈或导出 Session。

### 失败

两条路由均在查询无效时返回 `400`、Session 不存在时返回 `404`、服务缺失或准备失败时返回经过清理的 `500`。取消原因保持原样，不会转换为服务端错误。GET 开始后的 ZIP 失败由浏览器下载管理器报告，而非准备弹窗。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

Connection 拥有认证 Fetch 分发、Host/Origin 检查和路由释放。本包拥有查询校验、活动日志 flush、规范序列化、附件收集与响应语义。ZIP 写入器使用 64 KiB 字节队列，并在压缩器推送之间等待消费者容量；请求中止与消费者取消会停止生产者并关闭活动文件流。

Client 只注册现有右键菜单行与根 overlay。下载和复制控制器发布由菜单、弹窗和提示观察的快照；`command/executed` 仅在 `/export` 确认成功后启动 ZIP 下载。两个控制器都在插件释放时取消待完成工作并等待静止状态。不需要产品分析或厂商账号服务。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | Host 命令、配置与导出路由 |
| [`src/archive.ts`](src/archive.ts) | 逻辑日志序列化、附件与有界 ZIP 生成 |
| [`src/markdown.ts`](src/markdown.ts) | 已提交历史记录的纯转换 |
| [`src/routes.ts`](src/routes.ts) | Host 绝对路径与 Client 文档相对路由 |
| [`src/client/index.ts`](src/client/index.ts) | Client 菜单贡献与根 overlay |
| [`src/client/controller.ts`](src/client/controller.ts) | 按 Session 管理的下载状态与预检生命周期 |
| [`src/client/copy-controller.ts`](src/client/copy-controller.ts) | 单一待完成剪贴板操作与结果分类 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [Connection](../../client/connection/README.zh.md)——认证 Fetch 分发与浏览器传输。
- [Session 查询](../session-query/README.zh.md)——分离的活动优先读取与谱系。
- [Session 持久化](../../session/session-persistence/README.zh.md)——逻辑读句柄与产物元数据。
- [右键菜单](../../client/ui-context-menu/README.zh.md)——捕获的 Session Header 目标与贡献操作。

-----

<a id="model-experience"></a>
## 模型体验

### 用户导出与复制控件

#### 模型看到什么

无。`/export` 记录用户命令生命周期，但不创建模型轮次；菜单导出与 Markdown 复制不追加 Session 事件。ZIP 和剪贴板输出不进入模型历史。

#### Token 影响

为零。路由与浏览器控件均不改变模型请求。

#### KV Cache 影响

无。仅日志命令生命周期与浏览器操作不会改变派生请求前缀。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

以下是当前导出边界，而非任务积压。

- **目标由浏览器管理**——不提供 Host 路径写入器或原生目录导出；已经接受的下载与剪贴板写入不能通过插件释放回滚。
- **弹窗仅覆盖预检**——GET 开始后的子日志或附件失败由浏览器下载管理器报告。
- **仅支持 ZIP32**——不写入 ZIP64 记录。条目未压缩与压缩尺寸、中央目录尺寸及起始偏移可达到 `0xFFFFFFFF`（`4,294,967,295` 字节），条目数可达到 `0xFFFF`（`65,535`）。这些全一字段只有在存在对应 ZIP64 记录时才是 ZIP64 占位值，并不会自动切换格式。UTF-8 条目名可占 `65,535` 字节。已知附件尺寸在读取前检查，实际条目输入与压缩器输出也会累计计数。越界会中止生产、释放待完成的容量等待和活动文件流，并使下载失败；不会输出正常 ZIP 尾部、截断数据或自动重试。这些是编码字段限制，并非归档总长度四 GiB 上限；fflate 保留中央目录元数据，并将目录及其 22 字节结束记录一次性分配输出。依据为 [PKWARE APPNOTE](https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT) 的 4.3.7、4.3.9、4.3.12、4.3.16、4.4.1.4 和 4.5.3 节。
- **Markdown 仅含已提交历史**——未稳定的实时分块不会出现；子日志仅由 ZIP 导出，结构性标签使用英文，原始文本保持不变。
- **记录文本与逻辑日志完整缓冲**——Markdown 及其 Blob 完整保留，每份逻辑日志在压缩前序列化；不截断记录，也不额外设置记录字节上限。附件文件与 ZIP 输出仍以流传输。
- **来源元数据是单独观察**——`stat` 独立于已提交日志快照，活动事件可能领先于报告的产物；未物化的 Session 没有来源路径块。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

无。

</details>
