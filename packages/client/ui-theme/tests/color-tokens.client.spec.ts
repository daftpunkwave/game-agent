/** Feature client styles color through ui-theme aliases, never static palette steps or literal colors. */
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { atRuleBlock, packageFiles, parseRules } from './stylesheet-scan.ts'

/**
 * Files whose colors are owned artwork or run before ui-theme loads, keyed by
 * repo-relative suffix.
 */
const EXEMPT_FILES: Record<string, string> = {
  'packages/client/ui-primitives/src/FileTypeIcon.module.css': 'file-type artwork palette',
  'packages/client/ui-primitives/src/FileTypeIcon.tsx': 'file-type artwork palette',
  'packages/client/ui-primitives/src/ansi.ts': 'ANSI SGR palette mapping',
  'packages/client/web/src/boot-page.module.css': 'boot page paints before ui-theme loads',
  'packages/client/web/src/base.css': 'shell fallbacks before ui-theme loads',
}

/** Alpha masks and box-shadow ink are geometry, not themed surface or label colors. */
const EXEMPT_PROPERTIES = /^(-webkit-)?mask(-image)?$|^box-shadow$/

/** Hex, color-function, and `white`/`black` literals; other CSS named colors are outside this check. */
const LITERAL_COLOR = new RegExp([
  String.raw`#[0-9a-f]{3,8}\b`,
  String.raw`\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|light-dark)\([^)]*\)`,
  String.raw`(?<![\w-])(white|black)(?![\w-])`,
].join('|'), 'gi')

/** Whether a matched literal has zero alpha, so it paints nothing in any palette. */
function transparentLiteral(literal: string): boolean {
  return /\/\s*0(\.0*)?%?\s*\)$|^(rgba|hsla)\(([^,]*,){3}\s*0(\.0*)?%?\s*\)$/i.test(literal)
}

/** Whether a file is listed in {@link EXEMPT_FILES}. */
function exempt(file: string): boolean {
  return Object.keys(EXEMPT_FILES).some(suffix => file.endsWith(suffix))
}

/**
 * Color violations in one stylesheet.
 * @param css - stylesheet text.
 * @returns `selector { property: value }` descriptions of each violating declaration.
 */
function colorViolations(css: string): string[] {
  return parseRules(css).flatMap(rule => rule.declarations
    .filter(([property, value]) => !EXEMPT_PROPERTIES.test(property) && (
      value.includes('--ui-static-')
      || [...value.matchAll(LITERAL_COLOR)].some(([literal = '']) => !transparentLiteral(literal))
    ))
    .map(([property, value]) => `${rule.selectors.join(', ')} { ${property}: ${value} }`))
}

/** Stylesheets, scripts and manifests under packages/, collected in one directory walk shared by every test. */
const scanned = packageFiles(name => name === 'package.json' || name.endsWith('.css') || /\.tsx?$/.test(name))
const stylesheets = scanned.filter(file => file.endsWith('.css'))
const scripts = scanned.filter(file => /\.tsx?$/.test(file))

/** Package roots outside packages/client whose manifest declares `gameAgent.client`. */
const roots = scanned.filter(file => file.endsWith('/package.json')).flatMap((file) => {
  const manifest = JSON.parse(readFileSync(file, 'utf8')) as { gameAgent?: { client?: object } }
  return manifest.gameAgent?.client === undefined ? [] : [file.slice(0, -'package.json'.length)]
})

/** Whether a file is feature source covered by the checks: Client package `src/`, not ui-theme sheets or exemptions. */
function featureSource(file: string): boolean {
  return (file.includes('/packages/client/') || roots.some(root => file.startsWith(root)))
    && file.includes('/src/')
    && !file.includes('/packages/client/ui-theme/src/styles/')
    && !exempt(file)
}

it('rejects static palette steps and literal colors outside box shadows, masks and alpha-0 literals', () => {
  expect(colorViolations(`
    .a { color: var(--ui-static-blue-500); }
    .b { background: #2C2C2E; }
    .c { border-color: rgb(255 255 255 / 0.55); }
    .d { --local: color-mix(in srgb, var(--ui-static-neutral-00) 5%, transparent); }
    .e { color: rgb(0, 0, 0); }
    .f { fill: white; }
    .g { color: oklch(70% 0.1 250); }
  `)).toEqual([
    '.a { color: var(--ui-static-blue-500) }',
    '.b { background: #2C2C2E }',
    '.c { border-color: rgb(255 255 255 / 0.55) }',
    '.d { --local: color-mix(in srgb, var(--ui-static-neutral-00) 5%, transparent) }',
    '.e { color: rgb(0, 0, 0) }',
    '.f { fill: white }',
    '.g { color: oklch(70% 0.1 250) }',
  ])
  expect(colorViolations(`
    .a { color: var(--ui-alias-label-primary); }
    .b { box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12); }
    .c { mask-image: linear-gradient(#000, transparent); }
    .d { border-left: 3px solid rgb(255 255 255 / 0); }
    .e { border-color: rgba(0, 0, 0, 0); transition: var(--white-space, none); }
  `)).toEqual([])
})

it('keeps feature stylesheets on alias tokens', () => {
  const files = stylesheets.filter(featureSource)
  expect(files.length).toBeGreaterThan(0)
  const failures = files.flatMap(file => colorViolations(readFileSync(file, 'utf8')).map(violation => `${file}: ${violation}`))
  expect(failures).toEqual([])
})

it('keeps static palette steps out of feature scripts', () => {
  const files = scripts.filter(file => !file.endsWith('.d.ts') && featureSource(file))
  expect(files.length).toBeGreaterThan(0)
  expect(files.filter(file => readFileSync(file, 'utf8').includes('--ui-static-'))).toEqual([])
})

it('names an existing file for every exemption', () => {
  for (const suffix of Object.keys(EXEMPT_FILES)) expect(scanned.some(file => file.endsWith(suffix)), suffix).toBe(true)
})

const paletteSource = readFileSync(new URL('../src/styles/design-platform.css', import.meta.url), 'utf8')
const contrastBlock = atRuleBlock(paletteSource, '@media (prefers-contrast: more)')
// Default-palette checks must not borrow the stronger accessibility override.
const paletteRules = parseRules(contrastBlock === undefined ? paletteSource
  : paletteSource.slice(0, contrastBlock.start + 1) + paletteSource.slice(contrastBlock.end))

type Rgb = readonly [number, number, number]

/** Resolve only the opaque hex, rgb and direct aliases used by control foreground/background pairs. */
function color(palette: Map<string, string>, token: string, seen = new Set<string>()): Rgb {
  if (seen.has(token)) throw new Error(`Cyclic color token: ${token}`)
  seen.add(token)
  const value = palette.get(token)
  const alias = value?.match(/^var\((--[\w-]+)\)$/)?.[1]
  if (alias !== undefined) return color(palette, alias, seen)
  const hex = value?.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i)
  if (hex !== undefined && hex !== null) return [Number.parseInt(hex[1]!, 16), Number.parseInt(hex[2]!, 16), Number.parseInt(hex[3]!, 16)]
  const rgb = value?.match(/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/)
  if (rgb !== undefined && rgb !== null) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
  throw new Error(`Unresolved control color: ${token} = ${value}`)
}

function luminance(rgb: Rgb): number {
  const linear = rgb.map(channel => channel / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722
}

function contrastColors(foreground: Rgb, background: Rgb): number {
  const a = luminance(foreground)
  const b = luminance(background)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function contrast(palette: Map<string, string>, foreground: string, background: string): number {
  return contrastColors(color(palette, foreground), color(palette, background))
}

/** Composite the supported translucent material expressions over a bounded backdrop. */
function paint(palette: Map<string, string>, token: string, backdrop: Rgb): Rgb {
  const value = palette.get(token)
  const mix = value?.match(/^color-mix\(in srgb, var\((--[\w-]+)\) (\d+)%, transparent\)$/)
  const translucent = value?.match(/^rgb\((\d+) (\d+) (\d+) \/ (\d+)%\)$/)
  const foreground: Rgb = mix !== undefined && mix !== null ? color(palette, mix[1]!)
    : translucent !== undefined && translucent !== null ? [Number(translucent[1]), Number(translucent[2]), Number(translucent[3])]
      : color(palette, token)
  const alpha = mix !== undefined && mix !== null ? Number(mix[2]) / 100
    : translucent !== undefined && translucent !== null ? Number(translucent[4]) / 100 : 1
  return [
    foreground[0] * alpha + backdrop[0] * (1 - alpha),
    foreground[1] * alpha + backdrop[1] * (1 - alpha),
    foreground[2] * alpha + backdrop[2] * (1 - alpha),
  ]
}

it.each([false, true])('keeps functional glass ink legible over black and white backdrops, dark: %s', (dark) => {
  const browser = 'html:not([data-platform], [data-windows-titlebar]) body'
  const support = atRuleBlock(paletteSource, '@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))')
  expect(support).toBeDefined()
  const selectors = new Set(['body', browser])
  if (dark) {
    selectors.add('body[data-ds-dark-theme]')
    selectors.add(browser + '[data-ds-dark-theme]')
  }
  const palette = new Map([
    ...parseRules(paletteSource.slice(0, support!.start)).filter(rule => selectors.has(rule.selectors.join(', '))).flatMap(rule => rule.declarations),
    ...parseRules(paletteSource.slice(support!.start + 1, support!.end)).filter(rule => rule.selectors.join(', ') === browser).flatMap(rule => rule.declarations),
  ])
  for (const backdrop of [[0, 0, 0], [255, 255, 255]] as const) {
    for (const material of ['--ui-alias-glass-sheet-fill', '--ui-alias-glass-sidebar-fill', '--ui-menu-surface-fill']) {
      const fill = paint(palette, material, backdrop)
      for (const background of [fill, paint(palette, '--ui-alias-glass-highlight', fill)]) {
        for (const foreground of ['--ui-alias-label-primary', '--ui-alias-label-glass-secondary', '--ui-alias-label-glass-tertiary']) {
          expect(contrastColors(color(palette, foreground), background), foreground + ' on ' + material).toBeGreaterThanOrEqual(4.5)
        }
      }
    }
  }
})

it.each([
  ['native light', false, false],
  ['native dark', true, false],
  ['browser light', false, true],
  ['browser dark', true, true],
] as const)('keeps saturated and inverted control pairs legible in %s', (_name, dark, browser) => {
  const selectors = new Set(['body'])
  if (dark) selectors.add('body[data-ds-dark-theme]')
  if (browser) {
    selectors.add('html:not([data-platform], [data-windows-titlebar]) body')
    if (dark) selectors.add('html:not([data-platform], [data-windows-titlebar]) body[data-ds-dark-theme]')
  }
  const palette = new Map(paletteRules.filter(rule => selectors.has(rule.selectors.join(', '))).flatMap(rule => rule.declarations))
  for (const background of ['--ui-alias-brand-primary', '--ui-alias-label-primary']) {
    expect(contrast(palette, '--ui-alias-label-primary-foreground', background), background).toBeGreaterThanOrEqual(4.5)
  }
  for (const background of ['--ui-alias-button-primary-fill', '--ui-alias-button-primary-hover']) {
    expect(contrast(palette, '--ui-alias-button-primary-foreground', background), background).toBeGreaterThanOrEqual(4.5)
  }
  if (browser) {
    expect(contrast(palette, '--ui-alias-state-business-primary', '--ui-specific-sidebar-nav-item-active-accent')).toBeGreaterThanOrEqual(4.5)
  }
  for (const foreground of ['--ui-alias-toast-label', '--ui-alias-toast-action', '--ui-alias-toast-success', '--ui-alias-toast-warning']) {
    expect(contrast(palette, foreground, '--ui-alias-toast-bg'), foreground).toBeGreaterThanOrEqual(4.5)
  }
})

it.each([false, true])('keeps browser content labels legible on base and grouped surfaces, dark: %s', (dark) => {
  const selectors = new Set(['body', 'html:not([data-platform], [data-windows-titlebar]) body'])
  if (dark) {
    selectors.add('body[data-ds-dark-theme]')
    selectors.add('html:not([data-platform], [data-windows-titlebar]) body[data-ds-dark-theme]')
  }
  const palette = new Map(paletteRules.filter(rule => selectors.has(rule.selectors.join(', '))).flatMap(rule => rule.declarations))
  for (const background of [
    '--ui-alias-bg-base', '--ui-alias-bg-layer-1', '--ui-alias-bg-layer-2', '--ui-alias-bg-layer-3',
    '--ui-alias-bg-module-platform', '--ui-alias-card-fill', '--ui-alias-interactive-bg-hover-solid',
    '--ui-specific-sidebar-nav-item-active',
  ]) {
    for (const foreground of ['--ui-alias-label-primary', '--ui-alias-label-secondary', '--ui-alias-label-tertiary', '--ui-alias-label-caption']) {
      expect(contrast(palette, foreground, background), foreground + ' on ' + background).toBeGreaterThanOrEqual(4.5)
    }
  }
})

/** Default browser palette without borrowing increased-contrast overrides. */
function browserPalette(dark: boolean): Map<string, string> {
  const browser = 'html:not([data-platform], [data-windows-titlebar]) body'
  const selectors = new Set(['body', browser])
  if (dark) {
    selectors.add('body[data-ds-dark-theme]')
    selectors.add(browser + '[data-ds-dark-theme]')
  }
  return new Map(paletteRules.filter(rule => selectors.has(rule.selectors.join(', '))).flatMap(rule => rule.declarations))
}

it.each([false, true])('gives browser primary and secondary text at least 7:1 contrast without flattening hierarchy, dark: %s', (dark) => {
  const palette = browserPalette(dark)
  for (const background of ['--ui-alias-bg-base', '--ui-alias-bg-layer-1', '--ui-alias-bg-layer-2', '--ui-alias-bg-layer-3']) {
    for (const foreground of ['--ui-alias-label-primary', '--ui-alias-label-secondary']) {
      expect(contrast(palette, foreground, background), foreground + ' on ' + background).toBeGreaterThanOrEqual(7)
    }
  }
  const labels = ['--ui-alias-label-primary', '--ui-alias-label-secondary', '--ui-alias-label-tertiary']
    .map(token => luminance(color(palette, token)))
  expect(dark ? labels[0]! > labels[1]! && labels[1]! > labels[2]!
    : labels[0]! < labels[1]! && labels[1]! < labels[2]!).toBe(true)
  expect(color(palette, '--ui-alias-label-caption')).toEqual(color(palette, '--ui-alias-label-tertiary'))
})

it.each([false, true])('keeps browser status copy readable on content and its tinted badge fills, dark: %s', (dark) => {
  const palette = browserPalette(dark)
  for (const [foreground, tint] of [
    ['--ui-alias-state-success-primary', 0.10],
    ['--ui-alias-state-warn-primary', 0.12],
    ['--ui-alias-state-error-primary', 0.10],
  ] as const) {
    const ink = color(palette, foreground)
    for (const surface of ['--ui-alias-bg-base', '--ui-alias-bg-layer-1', '--ui-alias-bg-layer-2', '--ui-alias-bg-layer-3']) {
      const background = color(palette, surface)
      const fill: Rgb = [
        ink[0] * tint + background[0] * (1 - tint),
        ink[1] * tint + background[1] * (1 - tint),
        ink[2] * tint + background[2] * (1 - tint),
      ]
      expect(contrastColors(ink, fill), foreground + ' badge on ' + surface).toBeGreaterThanOrEqual(4.5)
    }
  }
  for (const [foreground, background] of [
    ['--ui-alias-state-success-primary', '--ui-alias-state-success-tertiary'],
    ['--ui-alias-state-warn-label', '--ui-alias-state-warn-tertiary'],
  ]) {
    expect(contrast(palette, foreground!, background!), foreground).toBeGreaterThanOrEqual(4.5)
  }
})

it.each([false, true])('keeps every browser syntax role readable on code and diff backgrounds, dark: %s', (dark) => {
  const browser = 'html:not([data-platform], [data-windows-titlebar]) body'
  const selectors = new Set([':root', browser])
  if (dark) {
    selectors.add('body[data-ds-dark-theme]')
    selectors.add(browser + '[data-ds-dark-theme]')
  }
  const syntax = readFileSync(new URL('../src/styles/shiki.css', import.meta.url), 'utf8')
  const palette = new Map([...browserPalette(dark), ...parseRules(syntax)
    .filter(rule => selectors.has(rule.selectors.join(', '))).flatMap(rule => rule.declarations)])
  for (const background of ['--ui-alias-markdown-code-block', '--ui-alias-file-diff-added-bg', '--ui-alias-file-diff-deleted-bg']) {
    for (const foreground of ['--shiki-foreground', ...[
      'constant', 'string', 'comment', 'keyword', 'parameter', 'function', 'string-expression', 'punctuation', 'link',
    ].map(role => '--shiki-token-' + role)]) {
      expect(contrast(palette, foreground, background), foreground + ' on ' + background).toBeGreaterThanOrEqual(4.5)
    }
  }
})

it.each([
  ['ui-sidebar/src/client/SidebarRoot.module.css', '.root'],
  ['ui-primitives/src/Modal.module.css', '.dialog'],
  ['ui-primitives/src/MenuSurface.module.css', '.surface'],
] as const)('retains two readable auxiliary text tiers on glass in %s', (suffix, selector) => {
  const file = stylesheets.find(candidate => candidate.endsWith(`/packages/client/${suffix}`))!
  const browser = ':global(:where(html:not([data-platform], [data-windows-titlebar]))) '
  const declarations = new Map(parseRules(readFileSync(file, 'utf8'))
    .filter(rule => rule.selectors.join(', ') === browser + selector).flatMap(rule => rule.declarations))
  expect(declarations.get('--ui-alias-label-secondary')).toBe('var(--ui-alias-label-glass-secondary)')
  expect(declarations.get('--ui-alias-label-tertiary')).toBe('var(--ui-alias-label-glass-tertiary)')
  expect(declarations.get('--ui-alias-label-caption')).toBe('var(--ui-alias-label-glass-tertiary)')
})

it.each([
  ['ui-trajectory/src/client/TrajectoryTimeline.module.css', '.earlierHistory', '--ui-alias-label-secondary'],
  ['ui-trajectory/src/client/TrajectoryTable.module.css', ".table tbody tr[data-timeline-focus='outside']", '--ui-alias-label-tertiary'],
] as const)('does not fade readable text a second time in %s', (suffix, selector, token) => {
  const file = stylesheets.find(candidate => candidate.endsWith(`/packages/client/${suffix}`))!
  const declarations = new Map(parseRules(readFileSync(file, 'utf8'))
    .filter(rule => rule.selectors.join(', ') === selector).flatMap(rule => rule.declarations))
  expect(declarations.get('color')).toBe(`var(${token})`)
  expect(declarations.has('opacity')).toBe(false)
})

it('subdues outside-interval tool names without changing ordinary names or status ink', () => {
  const file = stylesheets.find(candidate => candidate.endsWith('/ui-trajectory/src/client/TrajectoryTable.module.css'))!
  const rules = parseRules(readFileSync(file, 'utf8'))
  const outside = new Map(rules
    .filter(rule => rule.selectors.join(', ') === ".table tbody tr[data-timeline-focus='outside'] .toolCallNameTypeface")
    .flatMap(rule => rule.declarations))
  expect(outside.get('color')).toBe('var(--ui-alias-label-tertiary)')
  for (const [selector, token] of [
    ['.toolCallNameTypeface', '--ui-alias-label-primary'],
    ['.error', '--ui-alias-state-error-primary'],
    ['.toolAmber', '--ui-alias-state-warn-label'],
  ] as const) {
    const declarations = new Map(rules.filter(rule => rule.selectors.includes(selector)).flatMap(rule => rule.declarations))
    expect(declarations.get('color')).toBe(`var(${token})`)
  }
})

it('keeps the earlier-history control backing transparent over short first timeline spans', () => {
  const file = stylesheets.find(candidate => candidate.endsWith('/ui-trajectory/src/client/TrajectoryTimeline.module.css'))!
  const rules = parseRules(readFileSync(file, 'utf8'))
  const backgrounds = rules.filter(rule => rule.selectors.some(selector => selector.includes('.earlierHistory')))
    .flatMap(rule => rule.declarations.filter(([property]) => property === 'background' || property === 'background-image'))
  expect(backgrounds).toEqual([['background', 'transparent']])
})

it.each([false, true])('outlines the earlier-history glyph on its surface without painting over first spans, dark: %s', (dark) => {
  const file = stylesheets.find(candidate => candidate.endsWith('/ui-trajectory/src/client/TrajectoryTimeline.module.css'))!
  const declarations = new Map(parseRules(readFileSync(file, 'utf8'))
    .filter(rule => rule.selectors.join(', ') === '.earlierHistory').flatMap(rule => rule.declarations))
  const halo = ['-1px 0', '1px 0', '0 -1px', '0 1px']
    .map(offset => `${offset} 0 var(--ui-alias-bg-layer-2)`).join(', ')
  expect(declarations.get('text-shadow')?.replace(/\s+/g, ' ')).toBe(halo)
  expect(declarations.get('background')).toBe('transparent')
  expect(declarations.has('opacity')).toBe(false)
  expect(contrast(browserPalette(dark), '--ui-alias-label-secondary', '--ui-alias-bg-layer-2')).toBeGreaterThanOrEqual(4.5)
})

it.each([
  ['.toastSuccess', '--ui-alias-toast-success'],
  ['.toastError', '--ui-alias-toast-warning'],
] as const)('pairs the shortcut feedback icon %s with the always-dark toast surface', (selector, token) => {
  const file = stylesheets.find(candidate => candidate.endsWith('/ui-shortcuts/src/client/Reference.module.css'))!
  const declarations = new Map(parseRules(readFileSync(file, 'utf8'))
    .filter(rule => rule.selectors.join(', ') === selector).flatMap(rule => rule.declarations))
  expect(declarations.get('color')).toBe(`var(${token})`)
})

it.each([false, true])('keeps browser filled danger actions readable without borrowing status text foregrounds, dark: %s', (dark) => {
  const palette = browserPalette(dark)
  expect(contrast(palette, '--ui-alias-button-danger-foreground', '--ui-alias-button-danger-fill')).toBeGreaterThanOrEqual(4.5)
  const file = stylesheets.find(candidate => candidate.endsWith('/ui-attachment/src/FileCard.module.css'))!
  const declarations = new Map(parseRules(readFileSync(file, 'utf8'))
    .filter(rule => rule.selectors.join(', ') === '.removeFailed').flatMap(rule => rule.declarations))
  expect(declarations.get('background')).toBe('var(--ui-alias-button-danger-fill)')
  expect(declarations.get('color')).toBe('var(--ui-alias-button-danger-foreground)')
})

it('uses a defined error ink for a failed settings save', () => {
  const file = stylesheets.find(candidate => candidate.endsWith('/ui-primitives/src/settings-form/SettingsForm.module.css'))!
  const declarations = new Map(parseRules(readFileSync(file, 'utf8'))
    .filter(rule => rule.selectors.join(', ') === '.failed').flatMap(rule => rule.declarations))
  expect(declarations.get('color')).toBe('var(--ui-alias-state-error-primary)')
})

it.each([
  ['ui-primitives/src/Button.module.css', '.primary'],
  ['ui-primitives/src/Checkbox.module.css', '.mark'],
  ['ui-settings-models/src/client/ModelsSection.tsx', '.primary'],
  ['ui-message-feedback/src/client/FeedbackDialog.module.css', '.chipActive'],
] as const)('pairs the primary fill in %s with its dedicated foreground', (suffix, selector) => {
  // Models now delegates its primary paint to Button; assert the delegation as well as the shared ink.
  const sharedButton = suffix.endsWith('.tsx')
  if (sharedButton) {
    const source = readFileSync(new URL(`../../${suffix}`, import.meta.url), 'utf8')
    expect(source).toMatch(/<Button\s+variant="primary"/)
  }
  const owner = sharedButton ? 'ui-primitives/src/Button.module.css' : suffix
  const file = stylesheets.find(candidate => candidate.endsWith(`/packages/client/${owner}`))
  expect(file, owner).toBeDefined()
  const declarations = new Map(parseRules(readFileSync(file!, 'utf8')).filter(rule => rule.selectors.includes(selector)).flatMap(rule => rule.declarations))
  expect(declarations.get('color')).toBe('var(--ui-alias-button-primary-foreground)')
})

it('uses the text accent instead of a saturated button fill for recommendation badges', () => {
  const source = readFileSync(new URL('../../ui-user-questions/src/client/QuestionComposer.module.css', import.meta.url), 'utf8')
  const declarations = new Map(parseRules(source).filter(rule => rule.selectors.includes('.badge')).flatMap(rule => rule.declarations))
  expect(declarations.get('background')).toBe('var(--ui-specific-sidebar-nav-item-active-accent)')
  expect(declarations.get('color')).toBe('var(--ui-alias-state-business-primary)')
})
