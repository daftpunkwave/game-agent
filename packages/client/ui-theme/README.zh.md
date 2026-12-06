---
description: "game-agent Web 客户端的主题、字号与字体设置：--ui-* token 样式表、ThemeRuntime 状态、「通用」设置行与插件前引导。"
kind: "package-reference"
---

# @game-agent/client-ui-theme

[English](README.md) | 中文

## 概述

`@game-agent/client-ui-theme` 让 Web GUI 用户在设置中选择 `light`、`dark` 或 `system`，并分别设置正文、代码与终端的字体和字号。每个已认证浏览器都把这些值存入 `ui-theme` 设置命名空间，本地提供方默认将其持久化到 `$GAME_AGENT_HOME/game-agent.patch.yml`。插件通过 `prefers-color-scheme` 解析 `system` 并发布不可变的 `ThemeSnapshot`；ui-layout 把每份快照应用到文档。本包还提供 `--ui-*` token 样式表，并注入同步引导，使所选调色板、字号与字体在外壳加载前生效。第三方主题可通过 `ctx.theme` 注册别名 token 覆盖。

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

用户从设置（「通用」分区）的各行中切换配色方案、字号与字体；在每个已认证浏览器中，这些选择都会跨重启持久化。功能插件通过 `ctx.theme` 消费当前快照，并在 CSS 中读取 `--ui-*` token；它们不自行管理主题状态。

### 外观与字号

浏览器外壳遵循面向桌面的 Apple 设计原则：使用中性的浅色和深色表面、系统字体、紧凑控件、常规字段、卡片与弹窗协调使用的 8/12/16/24px 圆角体系，将强调色留给主要操作、选中态和链接。共享选择器、输入区、菜单和侧栏读取同一套别名配色。浏览器次级文字在浅色模式使用 `#4b4b52`，深色模式使用 `#cdcdd4`；三级文字与辅助标签分别使用 `#5c5c65` 和 `#b2b2bc`。主要和次级标签在基础表面及三层内容背景上满足 7:1 对比度，三级标签在共享卡片与选中底色上保持可读。成功、警告和错误文案保留独立的语义色相，在内容和浅染色徽标上满足 4.5:1 对比度。填充式危险操作控件将 `--ui-alias-button-danger-fill` 与 `--ui-alias-button-danger-foreground` 配对，独立于状态文字；浏览器深色配色在较亮的危险填充上提供反转文字色。主要填充色与 `--ui-alias-button-primary-foreground` 配对：浏览器饱和填充色上使用白色，原生桌面使用随主题反转的前景色。`--ui-alias-label-primary-foreground` 仍作为开关和单色选择标记的反转前景色。原生桌面材质保留平台专属 token。

窄屏浏览器设置中，三个外观选项同排显示，字号标签使用较小的间距。视口宽度不超过 767 CSS px 时（包括窄桌面窗口），字体输入行按标题、说明、输入框纵向排列，输入框占满可用宽度；字号步进器保持在标签右侧。更宽的视口保留字体输入行的横向排列。Windows 和 macOS 桌面窗口的外观选项保留换行，字号标签保留标准间距。主指针精度较低的设备上，字体输入框使用 16 px 文字。

插件在「通用」分区注册「界面外观」选项与「NPC 对话字号」步进器。步进器后的「更多字体设置」按钮在其下方展开一个区域，每次打开设置时均为折叠状态，其中包含正文、代码与终端各自的字体行，以及代码与终端的字号步进器。正文步进器接受 10 至 22 px 的整数，默认值为 14 px。它以相同增量调整会话标题与基础文本，包括用户气泡与 composer 草稿；流内行的标题、摘要与表格跟随比正文低一档的字号，小号文本保持固定字号。代码步进器（10–16 px，默认 11）设置代码块字号；行内代码保持大 1 px，工具输出的小号变体使用相同字号。终端步进器（10–20 px，默认 13）设置侧栏终端的单元格字号；修改后保留 shell 与输出，并重新适配网格。每次通过的变更都经 Host settings API 写入。连续快速变更按操作顺序携带命名空间 revision 串行写入，最新写入被拒时重新加载持久值。

Desktop 的固定快捷键 `Cmd`/`Ctrl` + `+`（或 `=`）和 `Cmd`/`Ctrl` + `-` 同时将正文、代码与终端字号增减 1 px，各自沿用其取值范围。每次实际按下按键，通过一次设置操作保存变化字段；长按不会连续调整字号。这些操作显示在快捷键参考中，可在主文档的对话框和文本输入框内使用，但会让已消费输入的本地控件先处理；终端输入保留自身的按键处理。Web 保留浏览器的缩放快捷键。

### 字体

三行分别独立设置正文字体（界面与会话正文）、代码字体（代码块、行内代码及其他使用 `--ds-font-family-code` 的文本）与侧栏终端字体。每个输入框接受逗号分隔的字体名，失焦或按 Enter 时提交；清空输入框即恢复内置字体栈。服务会规范化每个列表：去掉引号、反斜杠、尖括号与控制字符，并给 CSS 通用字体族以外的名称加双引号，然后存入 `textFontFamily`、`codeFontFamily` 或 `terminalFontFamily`。用户列表排在该类内置字体栈之前，因此本机缺少的字体会回退到默认字体。输入框接受任何已安装字体的名称，但不枚举本地字体。

### 注册主题

组合可以通过 `ctx.theme` 注册带别名 token 覆盖的第三方主题 id；覆盖层按注册顺序折入活动快照的 token 中。主题还可以替换产品图标：`ThemeDefinition.icons` 把 ui-primitives `ICON_SYMBOLS` 的 id 映射到完整的 SVG 文档。插件在 `body` 开头保留一个隐藏的图标 sprite，其 `<symbol>` 子元素采用活动主题的替换项，缺省时回退到默认值，因此替换图形可以是多色的，并可使用跟随调色板的 `currentColor` 或 `--ui-*` 变量绘制。替换标记与注册它的插件代码同等受信任。`register` 会拒绝未知 id、根元素不是带 `viewBox` 且格式正确的 SVG 命名空间 `<svg>` 的文档、会作用于整个文档的 `<style>` 或 `<script>` 元素，以及不以 `<symbol id>-` 开头的元素 id。根元素的 `width`、`height`、`class` 和 `aria-hidden` 会被忽略，因为图标尺寸由使用处决定。渐变及其他绘制服务器在 sprite 中解析其色标，因此会跟随调色板 token，但不跟随使用处的颜色覆盖。移除其中一个绝不会覆盖最后一个持久化的内置偏好。第三方主题 id 仍是进程内扩展，不会跨越内置 settings schema。

### 插件前调色板

当主机组合包含 HTTP 服务器时，宿主侧会把已注册的 `ui-theme` 设置或 schema 默认值嵌入每份 index 响应。head CSS 会在任何脚本运行前选择文档画布的配色方案，其中 `system` 偏好使用 `prefers-color-scheme` 查询；随后，body 脚本会在加载页面和应用脚本之前设置 `body[data-ds-dark-theme]`、`--game-agent-content-font-size`、`--game-agent-code-font-size`、`--game-agent-terminal-font-size` 以及每个非空的 `--game-agent-font-family-<role>` 列表，因此首帧绘制就采用所选调色板与正文、代码字号，`ThemeRuntime` 也从已保存的主题偏好、字号与字体开始，不会先渲染默认值。

-----

<a id="understand-the-implementation"></a>
## 理解实现

公共菜单通过 `MenuSurface` 共享 `--ui-menu-surface-fill` 和模糊，平台代码须保留这些 token 值。菜单吸顶分组标题可独立于菜单材质使用 `--ui-alias-menu-group-header-fill`。其他浮层使用 `--ui-specific-menu`，在没有菜单底层时保留 macOS 上接近不透明的填充。源码约束见样式参考。Web 模态遮罩使用 8px 背景模糊，菜单使用 24px 模糊和 90% 不透明填充；原生桌面遮罩保留平台行为。

Web 窗体浮层与导航通过 86% 不透明度的窗体填充、84% 不透明度的侧栏填充，以及 28px 背景模糊和 135% 饱和度，近似常规液态玻璃。`--ui-glass-sheen` 与 `--ui-glass-inner-shadow` 提供克制的高光和边缘，不实现动态折射。这些 token 仅在支持背景滤镜时启用。设置正文、预设行与工具列表保持不透明或无独立容器；玻璃效果仅作用于功能层底部元素，使固定定位子控件继续按视口定位。`--ui-alias-label-glass-secondary` 与 `--ui-alias-label-glass-tertiary` 保留两档辅助文字层级；两者在受支持材质与纯黑或纯白背景合成后均满足 4.5:1 对比度。减少透明度和提高对比度时恢复不透明填充，取消模糊、高光和边缘效果；提高对比度还会强化次级文字和字段边框。

<details>
<summary>实现细节——点击展开</summary>

字号控件按实际内容与行的右边缘对齐。代码和终端字号以 px 单位结束，不为正文字号的展开按钮预留空位。

服务拥有主题、字号与字体状态并发布快照。ui-layout 展示转换器应用这些快照，token 样式表则拥有颜色与会话文本尺度。

### 样式表

当 document 有关联的 window 时，样式安装器在 document 根节点发布 `--game-agent-hairline-width`，并通过一个设备像素比监听器更新它。没有 window 的文档仍安装样式表，并使用 CSS fallback 宽度。该宽度对应 0.5px 边框向下取整到整物理像素后的结果，最小为一个物理像素。只有显式读取该变量的样式会使用这一宽度；插件卸载时释放监听器并恢复根节点上原有的声明。

`base.css` 持有共享圆角尺度、标题字重、字体 token、设置卡片材质别名与不透明的玻璃默认值。安装的字体支持时，浏览器排版启用光学字号；页面标题使用半粗字重，预设名称和控件使用中等字重，说明文字使用常规字重。`--game-agent-font-family-text-default` 与 `--game-agent-font-family-code-default` 在 `:root` 上保存内置字体栈；在 `body` 上，`--ui-font-family` 与 `--ds-font-family-code` 把 `--game-agent-font-family-text` 与 `--game-agent-font-family-code` 排在这些字体栈之前，未设置的列表解析为内置字体栈（重复一次，字体匹配会忽略重复项）。材质别名在 `body` 上随当前色板解析。组件圆角选择遵循 Web 样式参考。

`src/styles/` 下有八张样式表，由 ui-theme 的动态客户端 entry 依次导入：`base.css`、`corner-shape.css`、`design-platform.css`、`focus.css`、`onboarding.css`、`scrollbar.css`、`gradient-shadow-text.css` 与 `shiki.css`。客户端 bundle 将其编译并注入为插件持有的全局样式，因此卸载与 HMR（热模块替换）会随 ui-theme 一同移除。`scrollbar.css` 消费 `--ui-alias-scrollbar-*` token，必须排在声明这些 token 的 `design-platform.css` 之后。状态标记使用各自的语义状态 token；`--ui-alias-state-done-primary` 标记已完成的工作（例如已合并的变更请求），浅色主题为 violet-600，深色主题为 violet-400。`--ui-alias-bg-document-selection` 在浏览器中使用 24% 不透明度的强调色，原生桌面使用 40% 的 blue-500，供保留文档原色的选区使用。`design-platform.css` 还负责代码差异底色的别名及其静态透明度色阶，以及文件对比所用的 `--ui-alias-file-diff-*` 代码区、行号区和标记配色；`shiki.css` 负责语法颜色；浏览器注释和标点跟随共享文字层级，所有语法角色在默认代码底色及新增／删除差异底色上满足 4.5:1 对比度。

[`focus.css`](src/styles/focus.css) 提供 `:focus-visible` 兜底：通过 `var(--ui-focus-ring-color, var(--ui-alias-state-business-primary))` 声明焦点环颜色，并通过 `--ui-focus-ring-width` 声明标准宽度，但不声明轮廓样式——因此禁用轮廓的控件仍然不绘制，而没有自有焦点环的控件保持标准几何，而不是落到 Chromium 的 `auto 1px`。浏览器配色将该蓝色解析为浅色模式的 `#0066CC` 和深色模式的 `#90BFFF`；原生桌面保留 `#4176E6` 与 `#7AAAFF`。组件轮廓与焦点环阴影使用同一颜色表达式，包括后代和伪元素上的环。`--ui-focus-ring-width`（2px）是标准宽度；密集表格与工具栏可以保留 1px，offset 仍由组件决定。

指针模态下，`html[data-input-modality='pointer'] body :focus-visible:not(:read-write)` 将焦点环颜色设为透明。后代与伪元素继承该值；规则不清除 `box-shadow`，因此 elevation 阴影与选中态边框独立于焦点环可见性。匹配 `:read-write` 的可编辑文本控件在点击时保留自身焦点反馈。[输入模态](../ui-primitives/README.zh.md#input-modality)决定何时恢复键盘焦点样式；它不移动 DOM 焦点。

菜单图标使用 `--ui-alias-menu-icon`：浅色模式为 neutral-bluish 800，深色模式为 `label-primary-dimmed`。

`--ui-alias-illustration-*` token 分别定义分层装饰插画的背景、前层表面、后层、投影、内嵌填充与细节配色。表盘使用内嵌填充。深色配色让前层表面比后层和背景更亮；内嵌填充与投影沿用后层色调。

`base.css` 仅抑制[基础控件焦点工具](../ui-primitives/README.zh.md)通过 `data-game-agent-automatic-focus` 标记的聚焦元素外轮廓线；正常键盘焦点样式、边框、阴影及错误状态保持不变。

系统提示使用 `--ui-alias-toast-bg`、`--ui-alias-toast-label` 和 `--ui-alias-toast-action`，在各调用方之间统一背景、文字与操作颜色。`--ui-alias-toast-success` 和 `--ui-alias-toast-warning` 让状态图标在始终为深色的表面上保持清晰；四种前景角色在两种默认提示背景上均满足 4.5:1 对比度。悬停卡片使用 `--ui-alias-hovercard-bg`、三档 `--ui-alias-hovercard-label-*`，以及 `--ui-alias-hovercard-state-done` 和 `--ui-alias-hovercard-state-error` 状态颜色；该表面在两套配色中均保持深色。`--ui-alias-label-on-color` 是饱和填充（如发送按钮）上的白色文字。计划、日程和交付物卡片共用 `--ui-alias-card-fill`、`--ui-alias-card-fill-hover` 和 `--ui-alias-card-tile-fill`；`--ui-alias-json-tree-*` 为 JSON 树语法着色，`--ui-alias-chart-*` 为上下文占用各类别着色，`--ui-alias-border-selected` 用于选中的选项卡片，`--ui-alias-trajectory-accent` 用于轨迹轮次高亮。组件专属值使用 `--ui-specific-*`：引导页主视觉文字、文件上传进度轨道、右侧边栏显现闪烁颜色，以及 macOS 上侧边栏的玻璃控件、底色层和色调。文档预览配对使用 `--ui-alias-bg-document-preview` 与 `--ui-alias-label-document-preview`，使底色与状态文字遵循相同主题。Tooltip 键帽使用 `--ui-alias-tooltip-key-bg`，由各主题的 tooltip 背景派生稍浅的填充。开关滑块读取 `--ui-alias-switch-thumb`：浅色模式为纯白，深色模式为 neutral-bluish 400，使关闭态滑块比轨道更亮，同时避免纯白在暗色下过亮。

`--ui-alias-label-shimmer` 为共享文字扫光提供叠加色：浅色配色使用 30% alpha 的黑色，深色配色使用 45% alpha 的白色。`--ui-alias-label-deep-diving` 和 `--ui-alias-label-deep-diving-shimmer` 提供蓝色活动文本和扫光颜色；深色主题使用更亮、饱和度更低的文字，并以更亮的蓝色扫光。

`--ui-alias-turn-trigger-*` token 分别定义深浅主题下轮次触发通知的常态和悬停底色。 深色提示使用更亮的交互层色，使静止卡片与文本记录背景保持区分。

`brand-font.css` 导出本地 Montserrat Light、Regular 和 Medium 字体（正体、字重 300、400 和 500），`lib/styles/` 同时提供 `montserrat-light.woff2`、`montserrat-regular.woff2`、`montserrat-medium.woff2` 及其 SIL Open Font License。Desktop 将同一份样式表、字体和许可证打包，用于欢迎页品牌文字的离线显示；普通界面保留系统字体栈。

`corner-shape.css` 平滑所有圆角：在 `@supports (corner-shape: superellipse(1.5))` 内定义 `--ui-corner-shape`，并通过通配选择器应用到所有元素及其 `::before`/`::after`，因此不支持 `corner-shape` 的引擎保持普通圆弧。正圆形状——`border-radius: 50%` 的圆与胶囊半径——因超级椭圆会使其变形，须在所属组件样式表中把 `corner-shape: round` 与半径声明配对；corner-shape 样式表 spec 跨全部包样式表强制这一配对。

`gradient-shadow-text.css` 从 `--game-agent-content-font-size` 派生 `--game-agent-content-font-delta`，并以该增量移动 Markdown 标题与基础文本阶梯。它同时派生低一档变量 `--game-agent-content-font-size-secondary`（设置 ≤14 时为设置值 −1，>14 时为设置值 −2；默认设置下为 13 px）及配套的 `--game-agent-content-font-delta-secondary`，供表格变体与比正文低一档的流内行使用。紧凑的小号文本变体保持固定字号。代码变体（`--ui-font-markdown-code`、`-code-block`、`-code-block-small`）按 `--game-agent-code-font-delta`（`--game-agent-code-font-size` 与 11 px 之差）调整字号与行高。阶梯之外，用户气泡与 composer 草稿直接读取正文字号变量对，流内行的标题及摘要读取低一档变量对。浏览器浮层使用带方向偏移的 panel、prominent、soft 三档阴影，仅模态面板使用更强的深度。该表还持有阴影阶（`--ui-shadow-lv*`）、半透明菜单使用的 `--ui-menu-backdrop-filter` 与 elevation token：`--ui-elevation-stroke` 经可重绑的 `--ui-elevation-stroke-color` 画 0.5 px 发丝描边，`--ui-elevation-panel`/`--ui-elevation-prominent`/`--ui-elevation-soft`（composer 专用的柔和档）在描边之上叠加各平台的定向阴影，因此高层级表面设 `border: 0`，不会产生占布局的轮廓；派生 token 逐元素重声明，使表面对描边色的重绑真实生效。绘制 `--ui-specific-menu` 的高层级表面还会应用 `backdrop-filter: var(--ui-menu-backdrop-filter)`（样式参考）。 原生浅色菜单使用不透明度为 70% 的填充，原生深色菜单使用不透明度为 64% 的填充；深色菜单使用 `border-l3` 描边，浅色菜单使用 `border-l1` 描边。

`brand-font.css` 引用随包提供的 `montserrat-regular.woff2` / `montserrat-light.woff2` / `montserrat-medium.woff2`，其中包含 Montserrat Regular、Light 和 Medium 字体，SIL Open Font License 与样式表和 WOFF2 一同随包保存在 `lib/styles/`。`--ui-font-family-brand` 为品牌文字选择该字体，普通界面仍使用系统字体栈。源文件来自 Google Fonts 的 Montserrat 发布。Web 入口导入包的 `./brand-font.css` 导出，由 Vite 输出并解析字体资源，Web 构建也包含其许可。Web 应用（包括 Desktop 引导）可离线加载字体；原生凭证欢迎页保留系统字体。

`onboarding.css` 管理引导强调色、以紫色/蓝色/青色命名的渐变，以及卡片、复选框和次要操作的浅色与暗黑配色。卡片阴影的偏移与模糊尺寸由业务组件管理。

### 滚动条重新绑定

`scrollbar.css` 在 `body` 上把 `--game-agent-scrollbar-thumb` 与 `--game-agent-scrollbar-thumb-hover` 绑定到 l1 基础表面 token；高层级表面（菜单、浮层、对话框）在自己的容器上把它们重新绑定为 l2 token；这组变量的另一个合法目标是 `transparent`（ui-sidebar 在指针不在栏内时就这样重新绑定自己的列）。两者都通过 `@property` 注册为可继承的 `<color>` 属性，初始值为 `transparent`，因此表面可以为重新绑定添加过渡；ui-sidebar 就以这种方式让滑块淡出。WebKit 系浏览器默认使用 5px 的 `--game-agent-scrollbar-width`，并读取 `--game-agent-scrollbar-thumb-border` 与 `--game-agent-scrollbar-track-margin`；滚动表面可重新绑定它们，在较窄的可见滑块外保留较宽的拖动区域，或让轨道避开圆角两端。两条渲染路径在构造上互斥：Firefox 走 `@supports not selector(::-webkit-scrollbar)` 内的标准细滚动条，WebKit 系引擎走伪元素，因此几何与 hover 定制只经由伪元素路径生效。

### 偏好持久化

服务先以 schema 默认值立即提供自身，随后加载 `ui-theme` 命名空间，并把每次通过的主题、字号或字体变更经 Host settings API 写入。收到推送的设置变更时或重连后都会重新拉取该命名空间。自身写入尚未完成时，服务忽略重新拉取的配置段，避免较早写入的回显覆盖之后的修改；写入全部完成后再采用持久配置段。该持久化边界由 [Host 支撑的偏好参考](../ui-settings/README.zh.md) 拥有。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

以下页面覆盖布局展示转换器、token 消费方与样式规则。

- [ui-layout](../ui-layout/README.zh.md)——应用解析后主题快照的展示转换器。
- [ui-sidebar](../ui-sidebar/README.zh.md)——滚动条重新绑定约定的消费方。
- [ui-conversation](../ui-conversation/README.zh.md)——为 composer 席位消费 `--game-agent-scrollbar-width` 的消费方。
- Web 样式——Web 客户端组件的权威样式规则。
- an earlier design note——持久化策略决策。

-----

<a id="model-experience"></a>
## 模型体验

无。该包是浏览器端 UI 插件层，不注册任何面向模型的内容。

#### KV Cache 影响

无；该包既不组装也不发送提供方请求。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>


这些限制定义主题扩展表面与颜色权威；它们是当前包约束。

- **Web 玻璃是 CSS 近似实现**——背景模糊、中性填充和静态高光不实现苹果原生的动态折射。没有背景滤镜的浏览器保留不透明底层，不支持的无障碍媒体特性也无法检测相应系统偏好。
- **第三方主题是扩展点，不是产品**：注册主题意味着覆盖同名别名变量；目前不会验证一组覆盖是否完整。
- **token 样式表是颜色值的唯一权威来源**：设计系统中缺失的值会有意不补入；一律采用最接近的语义 token，设计负责人批准的新增值须在同一变更中以一个静态尺度层级与一个语义别名的形式进入。
- **只有产品图标可替换**：`ThemeDefinition.icons` 覆盖 ui-primitives 的产品图标集；文件类型、插件、站点与品牌图稿仍渲染固定的内联 SVG。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

无。

</details>
