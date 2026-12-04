---
description: "右侧 Sidebar 中限定在工作区内的文本、Markdown、代码和图片预览。"
kind: "package-reference"
---

# @game-agent/client-ui-sidebar-documentpreview

[English](README.md) | 中文

## 概述

在右侧 Sidebar 打开工作区文件，无需离开对话。纯文本、Markdown 和源码按受限分页加载，受支持图片以完整字节加载。各预览提供本地化加载与失败状态、重新载入、渲染器选择和阅读偏好。切换预览时，相邻文件树保留展开状态、宽度和滚动位置。所有预览内容、元数据和本地 Markdown 图片均限定在所寻址会话的工作区内。

## 目录

- [使用本包](#use-this-package)
- [支持的文件](#supported-files)
- [工作区隔离](#workspace-isolation)
- [导航与生命周期](#navigation-and-lifetime)
- [理解实现](#understand-the-implementation)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

<a id="use-this-package"></a>
## 使用本包

[Web bundle](../../bundle/web-app/README.zh.md) 以 `ui-sidebar-documentpreview` 挂载本包。Host 入口不执行操作；浏览器入口依赖工作区文件 Remote 命名空间、资源模型、右侧 Sidebar、本地化、slot 和文件拖放服务。本包不添加 Host 配置或模型工具。

`text` 标签类型以 fallback 优先级认领合法的会话作用域 `game-agent-resource://file/session/<sessionId>/<path>` 地址，更具体的已注册标签类型可以优先处理。导航地址始终是标签身份，`resourceAddress` 则选择由 Sidebar 持有的工作区受限元数据变体。没有会话的裸绝对地址不会被认领。

<a id="supported-files"></a>
## 支持的文件

| 内容 | 行为 |
|---|---|
| 纯文本和未知文本后缀 | UTF-8 分页、源码行定位、换行和加载更多控件 |
| Markdown | 增量文档渲染、代码块、YAML frontmatter 和安全本地图片 |
| 源码 | 共享语法高亮、行号、不含行号的复制和可选换行 |
| PNG、JPEG、GIF、WebP、BMP、ICO、SVG | 静态图片 Blob URL、适应宽度或固定缩放、溢出平移 |
| HTML | 仅显示可选择的源码，不执行 HTML，也不在 iframe 中预览 |
| 已知不支持的二进制容器 | 显示不支持内容状态，不发起内容读取 |

只有存在备选渲染器时才显示选择菜单。Markdown 和源码可切换为纯文本。图片不提供文本选项，SVG 除外，因为其源码是可读文本。SVG 字节只进入 `<img>` Blob URL，绝不进入应用 DOM 或 iframe。替换或卸载图片时撤销其 Blob URL。

开头的 YAML frontmatter 在 Markdown 上方以字段列表显示。无效 YAML 保留原文，未闭合的块仍按 Markdown 处理。解析器按需加载，不修改源文件。

<a id="workspace-isolation"></a>
## 工作区隔离

文本请求使用 `workspaceFiles.read(..., { offset, workspaceOnly: true }, signal)`。图片使用 `readBytes(..., { workspaceOnly: true }, signal)`。元数据和监听通过 `?workspaceOnly=1` 资源变体调用 `statPreview` 与 `changesPreview`。[Workspace Files 服务](../../api/workspace-files/README.zh.md)解析规范目标并检查其是否位于所寻址会话的工作区根目录内，包括祖先目录链接。通用文件系统读取保留自身原有契约。

本地 Markdown 图片目标仅解码一次，排除查询和片段后缀，通过带有 `baseFile` 与 `workspaceOnly: true` 的受限 `readBytes` 在源文件所在目录旁解析，不使用通用文件媒体路由。最多加载 16 个不同图片，同时读取最多两个，单图上限为 2 MiB、总上限为 32 MiB。不完整读取和失败目标保留为替代文本。成功读取的本地图片加入预览资源依赖，Host 变化可触发文档重新载入。关闭或替换文档时取消待处理读取并撤销保留的 URL。HTTP(S) 图片遵循共享 Markdown 基元的网络策略，原始 HTML 被省略。

<a id="navigation-and-lifetime"></a>
## 导航与生命周期

在文件标签中选择文件时，有足够空间就把预览打开在文件树旁，否则使用默认 Sidebar 位置。预览固定框架渲染已有的 `sidebar.files.navigator` 与 `sidebar.files.navigator.toggle` Factory。从该导航器打开另一个文件会替换当前预览标签，不丢弃分栏文件树、展开状态、宽度偏好或滚动位置。文件标签始终可用于返回完整文件列表。

每个预览按标签 id 保留累计分页、源版本、所选渲染器、换行、滚动偏好与加载状态。手动重新载入使旧请求失效并保留阅读偏好。自动刷新响应 Host 元数据变化；文件缺失和读取失败给出本地化说明，不把旧内容静默当作当前内容。关闭标签会中止其生命周期并释放保留内容。停靠或浮动不终止已打开标签的生命周期。

`openResource(address, { params: { line } })` 携带从 1 起算的源码行号。纯文本和代码渲染器顺序加载到该行或 EOF，再响应一次导航版本。Markdown 和图片渲染器响应行号导航但不移动内容。压缩摘要标签展示聊天行提供的 Markdown，不读取文件。

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>源码布局——点击展开</summary>

- [src/client/index.ts](src/client/index.ts) 注册预览注册表、标签正文、标题、语言资源和读取器。
- [src/client/definition.ts](src/client/definition.ts) 负责地址识别和受限资源持有。
- [src/client/PreviewFrame.tsx](src/client/PreviewFrame.tsx) 在加载状态切换时保持头部和文件导航器稳定。
- [src/client/TextPreview.tsx](src/client/TextPreview.tsx)、[face.ts](src/client/face.ts) 和 [store.ts](src/client/store.ts) 负责内容加载及逐标签阅读状态。
- [src/client/document/registry.ts](src/client/document/registry.ts) 选择渲染器，[resource-group.ts](src/client/document/resource-group.ts) 管理受限依赖订阅。
- [src/client/markdown/path-images.ts](src/client/markdown/path-images.ts) 管理受限本地图片加载和取消。
- [src/client/image/ImageBody.tsx](src/client/image/ImageBody.tsx) 和 [zoom/store.ts](src/client/zoom/store.ts) 管理图片阅读及保留的缩放偏好。
- [tests/](tests/) 覆盖渲染、导航、失败状态、刷新、资源持有与释放。[浏览器回归](../../../apps/web/tests/document-preview.e2e.ts)通过真实浏览器运行编译后的 Web profile。

</details>

<a id="model-experience"></a>
## 模型体验

无，本包仅为浏览器查看器，不注册模型工具、提示词段或会话事件。预览文件内容不会进入模型请求。

#### KV Cache 影响

无直接影响；文件查看和重新载入均位于模型回合之外。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

- **只读预览：** 不提供文件编辑、表格网格、Office 转换、PDF 查看器或可执行 HTML 预览。不支持的二进制格式显示明确说明。
- **内容受限：** 文本分页与完整图片受 Host 读取上限约束。较深源码行定位需要读取前序分页，不把任意二进制数据猜测为文本。
- **临时阅读状态：** 内容缓冲区和 Blob URL 不持久化，恢复标签时重新读取。滚动偏好描述像素距离，不跟踪语义段落位置。
- **本地 Markdown 图片：** 不支持的后缀、绝对或协议地址、失败读取和超出预算均保留为替代文本。文档脚本和样式不获得 Host 文件读取桥接。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

无。

</details>
