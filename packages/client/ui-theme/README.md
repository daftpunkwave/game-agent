---
description: "Theme, font-size, and font-family settings for the game-agent web client: --ui-* token stylesheets, ThemeRuntime state, General settings rows, and the pre-plugin bootstrap."
kind: "package-reference"
---

# @game-agent/client-ui-theme

English | [中文](README.zh.md)

## Summary

`@game-agent/client-ui-theme` lets Web GUI users choose `light`, `dark`, or `system`, and set the font and font size of text, code, and the terminal separately in Settings. Every authenticated browser stores these values in the `ui-theme` settings namespace, which the local provider persists in `$GAME_AGENT_HOME/game-agent.patch.yml` by default. The plugin resolves `system` through `prefers-color-scheme` and publishes immutable `ThemeSnapshot`s; ui-layout applies each snapshot to the document. The package also ships the `--ui-*` token stylesheets and injects a synchronous bootstrap so the selected palette, font size, and fonts apply before the shell loads. Third-party themes can register alias-token overrides through `ctx.theme`.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Users switch the color scheme, font sizes, and fonts from rows in Settings (General section); the choices persist across restarts in every authenticated browser. Feature plugins consume the current snapshot through `ctx.theme` and read the `--ui-*` tokens in CSS; they do not manage theme state themselves.

### Appearance and font size

The browser shell follows desktop-oriented Apple design principles: neutral light and dark surfaces, system typography, a coordinated 8/12/16/24px radius family for compact controls, regular fields, cards, and sheets, and accent color reserved for primary actions, selection, and links. The shared selector, composer, menus, and sidebar consume the same alias palette. Browser secondary text uses `#4b4b52` in light mode and `#cdcdd4` in dark mode; tertiary text and captions use `#5c5c65` and `#b2b2bc`. Primary and secondary labels meet 7:1 contrast on the base and three content layers; tertiary labels remain readable on shared card and selection fills. Success, warning, and error copy retains distinct semantic hues with 4.5:1 contrast on content and tinted badges. Filled danger controls use `--ui-alias-button-danger-fill` with `--ui-alias-button-danger-foreground`, separate from status text; the browser dark palette supplies inverted ink on its lighter danger fill. Primary fills pair with `--ui-alias-button-primary-foreground`: white on saturated browser fills, the theme-inverted foreground on native desktop. `--ui-alias-label-primary-foreground` remains the inverted ink for switches and monochrome selection marks. Native desktop materials retain their platform-specific tokens.

In narrow browser settings, the three Appearance choices share one row and font-size labels use a smaller gutter. At viewport widths up to 767 CSS px, including narrow desktop windows, font-family rows stack each title, description, and full-width field vertically. Font-size steppers stay to the right of their labels. Wider viewports retain horizontal font-family rows. Windows and macOS desktop windows retain wrapping Appearance choices and standard font-size label spacing. Font-family fields use 16 px text on devices with a coarse primary pointer.

The plugin registers Interface appearance choices and the NPC message font-size stepper in the General section. A More font settings button after the stepper expands a region below it, collapsed on every settings open, with a font row for each of text, code, and the terminal, plus the code and terminal font-size steppers. The text stepper accepts integer values from 10 through 22 px and defaults to 14 px. It changes conversation headings and base text by the same increment, including the user bubble and composer draft; flow-row titles, summaries, and tables follow one step under the body size, while small text keeps a fixed size. The code stepper (10–16 px, default 11) sets the code-block size; inline code stays 1 px larger, and the small tool-output variant uses the same size. The terminal stepper (10–20 px, default 13) sets the sidebar terminal cell font size; changing it keeps the shell and output and refits the grid. Each accepted change writes through the Host settings API. Rapid changes serialize in gesture order with namespace revisions, and a rejected latest write reloads the durable values.

Desktop's fixed `Cmd`/`Ctrl` + `+` (or `=`) and `Cmd`/`Ctrl` + `-` shortcuts change the text, code, and terminal font sizes together by 1 px, each within its own range. Each physical key press saves the changed fields in one settings mutation; holding a key does not repeat the adjustment. The actions appear in the shortcut reference and work in the main document, including dialogs and text inputs, unless a local control consumes the input; terminal input retains its own key handling. Web retains the browser's zoom shortcuts.

### Fonts

Three rows set the text font (interface and conversation text), the code font (code blocks, inline code, and other `--ds-font-family-code` text), and the sidebar terminal font independently. Each field takes comma-separated family names and commits on blur or Enter; an empty field restores the built-in stack. The service normalizes each list by dropping quotes, backslashes, angle brackets, and control characters and double-quoting every name except CSS generic families, then stores it in `textFontFamily`, `codeFontFamily`, or `terminalFontFamily`. The user list precedes the role's built-in stack, so a font missing on the machine falls back to the default. The field accepts any installed font name; it does not enumerate local fonts.

### Registering a theme

A composition can register a third-party theme id with alias-token overrides through `ctx.theme`; the override layer folds into the active snapshot's tokens in registration order. A theme can also replace product icons: `ThemeDefinition.icons` maps ui-primitives `ICON_SYMBOLS` ids to complete SVG documents. The plugin keeps one hidden icon sprite at the start of `body` whose `<symbol>` children follow the active theme's replacements and fall back to the defaults, so a replacement may be multi-color and may paint with `currentColor` or `--ui-*` variables that follow the palette. Replacement markup is trusted like the registering plugin's code. `register` rejects unknown ids, documents without a well-formed SVG-namespace `<svg>` root and `viewBox`, `<style>` or `<script>` elements, which would apply to the whole document, and element ids that do not start with `<symbol id>-`. The root's `width`, `height`, `class`, and `aria-hidden` are ignored because the use site sizes the icon. Gradients and other paint servers resolve their stops in the sprite, so they follow palette tokens but not use-site color overrides. Removing one never overwrites the last durable built-in preference. Third-party theme ids remain an in-process extension and do not cross the built-in settings schema.

### Pre-plugin palette

When the host composition includes an HTTP server, the host half embeds the registered `ui-theme` settings, or schema defaults, into each index response. Head CSS selects the document canvas color scheme before any script runs, including a `prefers-color-scheme` query for the `system` preference. A body script then sets `body[data-ds-dark-theme]`, `--game-agent-content-font-size`, `--game-agent-code-font-size`, `--game-agent-terminal-font-size`, and each non-empty `--game-agent-font-family-<role>` list before the loading page and application scripts, so the first paint uses the selected palette and text and code sizes, and `ThemeRuntime` starts from the saved preference, sizes, and fonts instead of rendering the defaults first.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

Shared menus use `--ui-menu-surface-fill` and blur through `MenuSurface`; platform code must preserve those token values. Sticky menu group headings can use `--ui-alias-menu-group-header-fill` independently of the menu material. Other overlays consume `--ui-specific-menu`, which keeps a nearly opaque macOS fill without a menu backing. The enforced source rules are defined in the styling reference. Web modal masks use an 8px backdrop blur; menus use a 24px blur and a 90%-opaque fill. Native desktop masks keep their platform behavior.

Web sheets and navigation approximate regular Liquid Glass with an 86%-opaque sheet fill, an 84%-opaque sidebar fill, and a 28px backdrop blur with 135% saturation. `--ui-glass-sheen` and `--ui-glass-inner-shadow` add a restrained highlight and rim, not an animated refraction effect. These tokens activate only when backdrop filtering is supported. Settings content, preset rows, and tool lists remain opaque or unboxed; only functional-layer backing elements consume the glass effects, so fixed child controls retain viewport positioning. `--ui-alias-label-glass-secondary` and `--ui-alias-label-glass-tertiary` preserve two auxiliary text tiers; both meet 4.5:1 contrast over the supported materials composited on black and white backdrops. Reduced-transparency and increased-contrast preferences restore opaque fills and remove blur, sheen, and rim; increased contrast also strengthens secondary labels and field borders.

<details>
<summary>Implementation internals — click to expand</summary>

Font-size controls align their actual content to the row’s right edge. Code and terminal rows end at the px unit without reserving space for the text row’s disclosure button.

The service owns theme, font-size, and font-family state and publishes snapshots. The ui-layout presenter applies those snapshots, and the token sheets own the color and conversation text scales.

### Stylesheets

The style installer publishes `--game-agent-hairline-width` on the document root and updates it through one device-pixel-ratio listener when the document has a window. Documents without a window receive the stylesheets and use the CSS fallback width. Its width matches a 0.5px border rounded down to whole device pixels, with a one-device-pixel minimum. Only styles that explicitly consume this variable use the width; plugin disposal releases the listener and restores the previous root declaration.

`base.css` owns the shared radius scale, heading weight, font tokens, settings-card material aliases, and opaque glass defaults. Browser typography uses optical sizing where the installed font supports it; page headings use semibold weight, preset names and controls use medium weight, and descriptions use regular weight. `--game-agent-font-family-text-default` and `--game-agent-font-family-code-default` hold the built-in stacks on `:root`; on `body`, `--ui-font-family` and `--ds-font-family-code` place `--game-agent-font-family-text` and `--game-agent-font-family-code` ahead of those stacks, and an unset list resolves to the built-in stack (repeated once, which font matching ignores). The material aliases resolve on `body`, alongside the active palette. Follow Web styling when choosing component radii.

`src/styles/` holds eight sheets imported in order by ui-theme's dynamic client entry: `base.css`, `corner-shape.css`, `design-platform.css`, `focus.css`, `onboarding.css`, `scrollbar.css`, `gradient-shadow-text.css`, and `shiki.css`. The client bundle compiles and injects them as plugin-owned global styles, so unload and HMR remove them with ui-theme. `scrollbar.css` consumes the `--ui-alias-scrollbar-*` tokens and must follow `design-platform.css`, which declares them. Status marks use their own semantic state tokens; `--ui-alias-state-done-primary` marks finished work, such as a merged change request, with violet-600 in the light palette and violet-400 in the dark palette. `--ui-alias-bg-document-selection` uses the browser accent at 24% opacity, or native blue-500 at 40%, for selections over original document colors. `design-platform.css` also owns the code-diff fill aliases and their static alpha palette entries, plus the `--ui-alias-file-diff-*` code, gutter, and marker palette for file comparisons; `shiki.css` owns syntax colors; browser comments and punctuation follow the shared text tiers, and every syntax role meets 4.5:1 contrast on default code and added/deleted diff backgrounds.

[`focus.css`](src/styles/focus.css) provides a `:focus-visible` fallback that names the ring colour through `var(--ui-focus-ring-color, var(--ui-alias-state-business-primary))` and the standard width through `--ui-focus-ring-width`, never the outline style — so a control that disables its outline stays paintless, and one that declares no ring keeps the standard geometry instead of Chromium's `auto 1px`. The browser palette resolves this blue to `#0066CC` in light mode and `#90BFFF` in dark mode; native desktop retains `#4176E6` and `#7AAAFF`. Component outlines and focus-ring shadows use the same colour expression, including rings on descendants and pseudo-elements. `--ui-focus-ring-width` (2px) is the standard width; dense tables and toolbars may keep 1px, and offsets remain component-owned.

In pointer modality, `html[data-input-modality='pointer'] body :focus-visible:not(:read-write)` makes the ring colour transparent. Descendants and pseudo-elements inherit that value; the rule does not clear `box-shadow`, so elevation and selected-state borders remain independent of ring visibility. Editable text controls matching `:read-write` retain their own focus feedback on click. [Input modality](../ui-primitives/README.md#input-modality) determines when keyboard focus styling resumes; it does not move DOM focus.

Menu icons use `--ui-alias-menu-icon`: neutral-bluish 800 in light mode and `label-primary-dimmed` in dark mode.

The `--ui-alias-illustration-*` tokens separate layered decorative artwork backgrounds, foreground surfaces, backing layers, shadows, inset fills, and details. Clock faces use the inset fill. The dark palette keeps foreground surfaces brighter than backing layers and backgrounds; inset fills and shadows share the backing tone.

`base.css` suppresses only the outline of focused elements marked `data-game-agent-automatic-focus` by the [primitive focus helper](../ui-primitives/README.md); ordinary keyboard focus styling, borders, shadows, and error states remain intact.

System toasts use `--ui-alias-toast-bg`, `--ui-alias-toast-label`, and `--ui-alias-toast-action` for a shared background, text, and action color across callers. `--ui-alias-toast-success` and `--ui-alias-toast-warning` keep status glyphs legible on the always-dark surface; all four foreground roles meet 4.5:1 contrast against both default toast backgrounds. Hover cards use `--ui-alias-hovercard-bg`, three `--ui-alias-hovercard-label-*` steps, and the `--ui-alias-hovercard-state-done` and `--ui-alias-hovercard-state-error` state colors; the surface stays dark in both palettes. `--ui-alias-label-on-color` is the white ink on saturated fills such as the send button. Plan, schedule, and deliverable cards share `--ui-alias-card-fill`, `--ui-alias-card-fill-hover`, and `--ui-alias-card-tile-fill`; `--ui-alias-json-tree-*` colors JSON tree syntax, `--ui-alias-chart-*` the context-meter categories, `--ui-alias-border-selected` selected choice cards, and `--ui-alias-trajectory-accent` the trajectory turn highlight. Component-specific values use `--ui-specific-*`: the guide hero ink, the file-upload progress track, the right-sidebar reveal-flash color, and on macOS the sidebar glass controls, washes, and tint. Document previews pair `--ui-alias-bg-document-preview` with `--ui-alias-label-document-preview` so the backdrop and status text follow the same theme. Tooltip keycaps use `--ui-alias-tooltip-key-bg`, a lighter fill derived from the tooltip background in each palette. Switch thumbs read `--ui-alias-switch-thumb`: white in light mode and neutral-bluish 400 in dark mode, so an off switch stays lighter than its track without the glare of pure white.

`--ui-alias-label-shimmer` supplies an overlay for the shared text shimmer: black at 30% alpha in the light palette and white at 45% alpha in the dark palette. `--ui-alias-label-deep-diving` and `--ui-alias-label-deep-diving-shimmer` supply the blue activity label and sweep; the dark palette uses a lighter, less saturated label with a brighter blue sweep.

The `--ui-alias-turn-trigger-*` tokens provide separate resting and hover backgrounds for Turn-trigger notices in each palette. Dark notices use brighter interactive layers so the resting card remains distinct from the transcript background.

`brand-font.css` exports the local Montserrat Light, Regular and Medium faces (normal style, weights 300, 400 and 500), with `montserrat-light.woff2`, `montserrat-regular.woff2`, `montserrat-medium.woff2` and its SIL Open Font License in `lib/styles/`. Desktop bundles the same stylesheet, font and license for offline welcome brand text; ordinary UI keeps its system font stack.

`corner-shape.css` smooths every rounded corner: inside `@supports (corner-shape: superellipse(1.5))` it defines `--ui-corner-shape` and applies it to all elements and their `::before`/`::after` through the universal selector, so engines without `corner-shape` keep circular corners. Full-round shapes — `border-radius: 50%` circles and pill radii — pair `corner-shape: round` with their radius in the owning component sheet because a superellipse deforms them; the corner-shape stylesheet spec enforces that pairing across every package stylesheet.

`gradient-shadow-text.css` derives `--game-agent-content-font-delta` from `--game-agent-content-font-size` and shifts the Markdown heading and base-text ladder by that increment. It also derives the secondary tier `--game-agent-content-font-size-secondary` (setting −1 at ≤14, setting −2 above; 13px at the default) with its own `--game-agent-content-font-delta-secondary` for the table variants and the flow rows one step under the body. Dense small variants stay fixed. The code variants (`--ui-font-markdown-code`, `-code-block`, `-code-block-small`) shift size and line height by `--game-agent-code-font-delta`, the difference between `--game-agent-code-font-size` and 11 px. Outside the ladder, the user bubble and composer draft read the body pair directly, and flow-row titles and summaries read the secondary pair. Browser elevation uses directional panel, prominent, and soft shadows, with stronger depth reserved for modal panels. The sheet also owns the shadow scale (`--ui-shadow-lv*`), the translucent-menu `--ui-menu-backdrop-filter`, and the elevation tokens: `--ui-elevation-stroke` draws a 0.5px hairline through the rebindable `--ui-elevation-stroke-color`, and `--ui-elevation-panel`/`--ui-elevation-prominent`/`--ui-elevation-soft` (the composer's softer tier) layer their platform-specific directional shadows over that stroke, so elevated surfaces set `border: 0` and carry no layout-consuming outline; the derived tokens are re-declared per element so a surface's stroke-color rebind takes effect. An elevated surface that paints `--ui-specific-menu` also applies `backdrop-filter: var(--ui-menu-backdrop-filter)` (styling reference). Native light menus use a 70%-opaque fill and native dark menus use a 64%-opaque fill; dark menus use the `border-l3` stroke and light menus use `border-l1`.

`brand-font.css` references the bundled `montserrat-regular.woff2` / `montserrat-light.woff2` / `montserrat-medium.woff2`, Montserrat Regular, Light, and Medium under the SIL Open Font License shipped with the stylesheet and WOFF2 under `lib/styles/`. `--ui-font-family-brand` selects this face for brand text; ordinary UI keeps the system font stack. The source is Google Fonts' Montserrat distribution. The Web entry imports the package's `./brand-font.css` export so Vite emits and resolves the font asset; the Web build also includes its license. The Web application, including Desktop onboarding, loads the font offline. The native credential welcome retains its system font.

`onboarding.css` owns the onboarding accent, named violet/blue/cyan gradients, and light/dark card, checkbox, and secondary-action colors. The feature owns card shadow offsets and blur sizes.

### Scrollbar rebinding

`scrollbar.css` binds `--game-agent-scrollbar-thumb` and `--game-agent-scrollbar-thumb-hover` on `body` to the l1 base-surface tokens; an elevated surface (menu, popover, dialog) rebinds them to the l2 tokens on its own container, and the pair's other legal target is `transparent` (ui-sidebar rebinds its column that way while the pointer is elsewhere). Both are registered with `@property` as inherited `<color>` properties whose initial value is `transparent`, so a surface can transition a rebinding; ui-sidebar fades its thumb out that way. WebKit-based browsers use a 5px default `--game-agent-scrollbar-width` and also read `--game-agent-scrollbar-thumb-border` and `--game-agent-scrollbar-track-margin`; a scroll surface may rebind them to keep a wide draggable rail around a narrower visible thumb or to inset the track from rounded ends. The two rendering paths are mutually exclusive by construction: Firefox takes the standard thin scrollbar inside `@supports not selector(::-webkit-scrollbar)`, and WebKit-based engines take the pseudo-elements, so geometry and hover customization apply only through the pseudo-element path.

### Preference persistence

The service provides itself immediately with the schema defaults, then loads the `ui-theme` namespace and writes each accepted theme, font-size, or font-family change through the Host settings API. Pushed settings changes and reconnects refetch the namespace. While its own writes are pending, the service ignores refetched sections, so an echo of an earlier write cannot revert a later change; it adopts the durable section once the writes settle. The persistence boundary is owned by the [Host-backed preferences reference](../ui-settings/README.md).

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

These pages cover the layout presenter, the token consumers, and the styling rules.

- [ui-layout](../ui-layout/README.md) — the presenter that applies the resolved theme snapshot.
- [ui-sidebar](../ui-sidebar/README.md) — a consumer of the scrollbar rebinding contract.
- [ui-conversation](../ui-conversation/README.md) — a consumer of `--game-agent-scrollbar-width` for the composer seat.
- Web styling — the authoritative styling rules for web client components.
- an earlier design note — the persistence policy decision.

-----

<a id="model-experience"></a>
## Model Experience

None, as the package is a browser-side UI plugin layer that registers nothing model-facing.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>


These limits define the theme extension surface and the color authority; they are current package constraints.

- **Web glass is a CSS approximation** — backdrop blur, neutral tint, and static highlights do not implement Apple's native dynamic refraction. Browsers without backdrop filtering retain opaque backing, and unsupported accessibility media features cannot detect the corresponding system preference.
- **Third-party themes are an extension point, not a product** — registering one means overriding same-named alias variables; no validation exists that an override set is complete.
- **The token sheets are the sole color authority** — values absent from the design system are deliberately not appended; the nearest semantic token wins, and design-owner-approved additions enter as a static step plus a semantic alias in the same change.
- **Only product icons are replaceable** — `ThemeDefinition.icons` covers the ui-primitives product icon set; file-type, plugin, site, and brand artwork still render fixed inline SVG.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
