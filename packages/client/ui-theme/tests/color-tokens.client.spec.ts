/** Feature client styles color through ui-theme aliases, never static palette steps or literal colors. */
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { packageFiles, parseRules } from './stylesheet-scan.ts'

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

const paletteRules = parseRules(readFileSync(new URL('../src/styles/design-platform.css', import.meta.url), 'utf8'))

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

function contrast(palette: Map<string, string>, foreground: string, background: string): number {
  const a = luminance(color(palette, foreground))
  const b = luminance(color(palette, background))
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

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
})

it.each([
  ['ui-primitives/src/Button.module.css', '.primary'],
  ['ui-primitives/src/Checkbox.module.css', '.mark'],
  ['ui-settings-models/src/client/ModelsSection.module.css', '.primaryButton'],
  ['ui-message-feedback/src/client/FeedbackDialog.module.css', '.chipActive'],
] as const)('pairs the primary fill in %s with its dedicated foreground', (suffix, selector) => {
  const file = stylesheets.find(candidate => candidate.endsWith(`/packages/client/${suffix}`))
  expect(file, suffix).toBeDefined()
  const declarations = new Map(parseRules(readFileSync(file!, 'utf8')).filter(rule => rule.selectors.includes(selector)).flatMap(rule => rule.declarations))
  expect(declarations.get('color')).toBe('var(--ui-alias-button-primary-foreground)')
})

it('uses the text accent instead of a saturated button fill for recommendation badges', () => {
  const source = readFileSync(new URL('../../ui-user-questions/src/client/QuestionComposer.module.css', import.meta.url), 'utf8')
  const declarations = new Map(parseRules(source).filter(rule => rule.selectors.includes('.badge')).flatMap(rule => rule.declarations))
  expect(declarations.get('background')).toBe('var(--ui-specific-sidebar-nav-item-active-accent)')
  expect(declarations.get('color')).toBe('var(--ui-alias-state-business-primary)')
})
