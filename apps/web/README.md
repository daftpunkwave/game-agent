# `@game-agent/web-frontend`

English | [中文](README.zh.md)

`apps/web` is the browser page of the `web` profile: a Vite build of the `@game-agent/client-web` boot shell into `apps/web/dist`, which `@game-agent/web-app` serves.

## Summary

Run `pnpm build` from the repository root; its last step builds the browser plugins and then this page. Start the page with `pnpm game-agent --profile web`. A bare `vite` or `vite preview` server is refused: the page needs the boot data the host injects into `index.html`.

## Table of Contents

- [What the build produces](#what-the-build-produces)
- [Source layout](#source-layout)

## What the build produces

| Output | Content |
|---|---|
| `dist/index.html` | The page; every URL in it is relative, so the host can serve it below a base path |
| `dist/assets/index-*.js` | The boot shell with the statically linked Client libraries (`client-store`, `client-ui-slots`, `client-ui-primitives`, `client-ui-dockkit`) and React |
| `dist/assets/vendor-*.js` | The math, highlighting, and Markdown parsing stack, which changes only when dependencies change |
| `dist/assets/langs/` | Highlighting grammars loaded on demand |
| `dist/assets/fonts/` | The brand font with its license, and the KaTeX fonts (WOFF2 only) |
| `dist/favicon.svg` | Paired-gateway mark on a compact rounded tile; contrasting ink and tile swap with system appearance, using the same contours as the in-app mark |

Workspace packages resolve through the `browser` condition of their exports, which points at their tsdown output under `lib/static/`; the plugins themselves are not in this build and reach the page at run time through `/plugins/`.

## Source layout

| File | Role |
|---|---|
| [`index.html`](index.html) | Page template |
| [`src/main.ts`](src/main.ts) | Browser entry: loads the brand font and starts the boot shell in `#root` |
| [`src/node-module-stub.ts`](src/node-module-stub.ts) | Browser stand-in for `node:module` used by the Kernel loader |
| [`vite.config.ts`](vite.config.ts) | Build configuration: chunking, build-time values, and the standalone-server guard |
| [`katex-fonts.ts`](katex-fonts.ts) | Keeps only the WOFF2 KaTeX font sources |
| [`public/`](public/) | Icon and web app manifest |
