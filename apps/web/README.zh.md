# `@game-agent/web-frontend`

[English](README.md) | 中文

`apps/web` 是 `web` 配置的浏览器页面：用 Vite 把 `@game-agent/client-web` 启动外壳构建到 `apps/web/dist`，由 `@game-agent/web-app` 提供。

## 概述

在仓库根目录运行 `pnpm build`，它的最后一步先构建浏览器插件，再构建本页面。用 `pnpm game-agent --profile web` 打开页面。单独运行 `vite` 或 `vite preview` 会被拒绝：页面需要宿主注入到 `index.html` 的启动数据。

## 目录

- [构建产物](#what-the-build-produces)
- [源码结构](#source-layout)

<a id="what-the-build-produces"></a>
## 构建产物

| 产物 | 内容 |
|---|---|
| `dist/index.html` | 页面；其中的地址都是相对地址，宿主可以把它放在任意基础路径下 |
| `dist/assets/index-*.js` | 启动外壳、静态链接的客户端库（`client-store`、`client-ui-slots`、`client-ui-primitives`、`client-ui-dockkit`）与 React |
| `dist/assets/vendor-*.js` | 公式、代码高亮与 Markdown 解析栈，只在依赖变化时改变 |
| `dist/assets/langs/` | 按需加载的高亮语法 |
| `dist/assets/fonts/` | 品牌字体及其许可证，以及 KaTeX 字体（仅 WOFF2） |
| `dist/favicon.svg` | 紧凑圆角底板上的双网关标记；文字色与底板色保持对比，并随系统外观交换，轮廓与应用内标记一致 |

工作区包通过导出里的 `browser` 条件解析到各自 `lib/static/` 下的 tsdown 产物；插件本身不在这次构建里，运行时经 `/plugins/` 加载到页面。

<a id="source-layout"></a>
## 源码结构

| 文件 | 作用 |
|---|---|
| [`index.html`](index.html) | 页面模板 |
| [`src/main.ts`](src/main.ts) | 浏览器入口：加载品牌字体，在 `#root` 启动外壳 |
| [`src/node-module-stub.ts`](src/node-module-stub.ts) | 内核加载器在浏览器里用的 `node:module` 替身 |
| [`vite.config.ts`](vite.config.ts) | 构建配置：分块、构建期常量与拒绝独立服务器 |
| [`katex-fonts.ts`](katex-fonts.ts) | 只保留 KaTeX 字体的 WOFF2 来源 |
| [`public/`](public/) | 图标与网页应用清单 |
