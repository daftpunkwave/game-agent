/**
 * Elevation stylesheet contract, asserted against the CSS text on disk:
 * gradient-shadow-text.css composes the elevation tokens from a rebindable
 * 0.5px hairline stroke plus soft layers, and no package rule pairs an
 * lv/elevation box-shadow with a neutral-border-token border — elevated
 * surfaces draw their neutral stroke inside the elevation shadow (border: 0),
 * never as a layout-consuming border beside it. State-colored borders (for
 * example the warn approval panels) stay real borders and are out of scope.
 */
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { atRuleBlock, packageStylesheets, parseRules } from './stylesheet-scan.ts'

/** Stroke-color indirection components may rebind per surface or state. */
const STROKE_COLOR = '--ui-elevation-stroke-color'
/** Shadow-token references that mark a rule as an elevated surface. */
const ELEVATED_SHADOW = /--ui-(?:shadow-lv|elevation-)/
/** Neutral border tokens; the state palette (--ui-alias-state-*) stays allowed. */
const NEUTRAL_BORDER = /--ui-alias-border-/

const sheetCss = readFileSync(
  fileURLToPath(new URL('../src/styles/gradient-shadow-text.css', import.meta.url)), 'utf8')
const platformCss = readFileSync(
  fileURLToPath(new URL('../src/styles/design-platform.css', import.meta.url)), 'utf8')

describe('elevation tokens', () => {
  const rules = parseRules(sheetCss)
  const bodyOnly = new Map(rules
    .filter(rule => rule.selectors.length === 1 && rule.selectors[0] === 'body')
    .flatMap(rule => rule.declarations))
  const perElement = new Map(rules
    .filter(rule => rule.selectors.includes('body *'))
    .flatMap(rule => rule.declarations))

  it('defaults the stroke color on body alone, so a surface rebind inherits', () => {
    // Declared per element, `body *` would beat inheritance on every
    // descendant and a surface's rebind could not reach the box that carries
    // the shadow; declared on body alone, the rebind inherits down.
    expect(bodyOnly.get(STROKE_COLOR)).toBe('var(--ui-alias-border-l4)')
    expect(perElement.has(STROKE_COLOR)).toBe(false)
  })

  it('declares the derived values per element, so a stroke rebind takes effect', () => {
    // A custom property computes with var() already substituted, and
    // descendants inherit that computed value: derived tokens declared only on
    // body would bake in body's stroke color, making every
    // --ui-elevation-stroke-color rebind a no-op. Per-element declarations
    // re-substitute against the color each element sees (the same contract
    // scrollbar.css states for --game-agent-scrollbar-thumb).
    expect(perElement.get('--ui-elevation-stroke')).toBe(`0 0 0 0.5px var(${STROKE_COLOR})`)
    for (const name of ['--ui-elevation-panel', '--ui-elevation-prominent', '--ui-elevation-soft']) {
      expect(perElement.get(name), name).toMatch(/^var\(--ui-elevation-stroke\), 0 /)
      expect(bodyOnly.has(name), name).toBe(false)
    }
  })

  it('defines the translucent menu material for both palettes', () => {
    expect(bodyOnly.get('--ui-mask-blur')).toBe('none')
    expect(bodyOnly.get('--ui-menu-backdrop-filter')).toBe('blur(40px) saturate(150%)')
    const platformRules = parseRules(platformCss)
    const value = (selector: string, token = '--ui-menu-surface-fill'): string | undefined => platformRules
      .filter(rule => rule.selectors.includes(selector))
      .flatMap(rule => rule.declarations)
      .findLast(([property]) => property === token)?.[1]
    expect(value('body')).toBe('rgba(252, 253, 254, 0.7)')
    expect(value('body[data-ds-dark-theme]')).toBe('rgba(48, 49, 54, 0.64)')
    expect(value('body', '--ui-specific-menu')).toBe('var(--ui-menu-surface-fill)')
    expect(value("html[data-platform='darwin'] body", '--ui-specific-menu')).toBe('rgba(248, 249, 250, 0.94)')
    expect(value("html[data-platform='darwin'] body[data-ds-dark-theme]", '--ui-specific-menu')).toBe('rgba(48, 49, 54, 0.94)')
  })
})

/** Elevated or isolated-background menu-fill rules that omit the shared backdrop filter. */
function translucentMenusWithoutBackdrop(css: string): string[] {
  return parseRules(css)
    .filter(rule => rule.declarations.some(([property, value]) =>
      (property === 'background' || property === 'background-color')
      && /^var\(--ui-(?:specific-menu|menu-surface-fill)\)$/.test(value)))
    .filter(rule => rule.declarations.some(([property, value]) =>
      property === 'box-shadow' && ELEVATED_SHADOW.test(value))
      || rule.selectors.some(selector => /::(?:before|after)$/.test(selector)))
    .filter(rule => !rule.declarations.some(([property, value]) =>
      property === 'backdrop-filter' && value === 'var(--ui-menu-backdrop-filter)'))
    .map(rule => rule.selectors.join(', '))
}

describe('translucent menu surfaces pair fill and filter', () => {
  it('rejects a menu fill without the shared backdrop filter', () => {
    expect(translucentMenusWithoutBackdrop(
      '.a { background: var(--ui-specific-menu); box-shadow: var(--ui-elevation-panel); }',
    )).toEqual(['.a'])
    expect(translucentMenusWithoutBackdrop(
      '.a { background: var(--ui-specific-menu); box-shadow: var(--ui-elevation-panel); backdrop-filter: var(--ui-menu-backdrop-filter); }',
    )).toEqual([])
    expect(translucentMenusWithoutBackdrop(
      '.a::before { background: var(--ui-specific-menu); }',
    )).toEqual(['.a::before'])
    expect(translucentMenusWithoutBackdrop(
      '.a::before { background: var(--ui-specific-menu); backdrop-filter: var(--ui-menu-backdrop-filter); }',
    )).toEqual([])
  })

  it('rejects a backed menu fill without the shared backdrop filter', () => {
    expect(translucentMenusWithoutBackdrop(
      '.a { background: var(--ui-menu-surface-fill); box-shadow: var(--ui-elevation-panel); }',
    )).toEqual(['.a'])
    expect(translucentMenusWithoutBackdrop(
      '.a { background: var(--ui-menu-surface-fill); box-shadow: var(--ui-elevation-panel); backdrop-filter: var(--ui-menu-backdrop-filter); }',
    )).toEqual([])
  })

  it('covers every package menu-fill consumer', () => {
    const missing = packageStylesheets().flatMap(file =>
      translucentMenusWithoutBackdrop(readFileSync(file, 'utf8'))
        .map(selectors => `${file} ${selectors}`))
    expect(missing).toEqual([])
  })

  it('keeps backdrop filtering on background layers when descendants use fixed positioning', () => {
    const surfaces = [
      ['packages/client/ui-primitives/src/MenuSurface.module.css', '.surface', '.material'],
      ['packages/client/ui-conversation/src/client/queue/QueueDock.module.css', '.panel', '.panel::before'],
    ] as const
    const files = packageStylesheets()
    for (const [suffix, container, background] of surfaces) {
      const file = files.find(candidate => candidate.endsWith(suffix))
      expect(file, suffix).toBeDefined()
      const rules = parseRules(readFileSync(file!, 'utf8'))
      const declarations = (selector: string) => new Map(rules
        .filter(rule => rule.selectors.length === 1 && rule.selectors[0] === selector)
        .flatMap(rule => rule.declarations))
      expect(declarations(container).has('backdrop-filter'), container).toBe(false)
      expect(declarations(background).get('background'), background).toBe(container === '.surface' ? 'var(--ui-menu-surface-fill)' : 'var(--ui-specific-menu)')
      expect(declarations(background).get('backdrop-filter'), background)
        .toBe('var(--ui-menu-backdrop-filter)')
    }
  })
})

/** Return one component selector's declarations without blending conditional siblings. */
function declarations(css: string, selector: string): Map<string, string> {
  return new Map(parseRules(css).filter(rule => rule.selectors.join(', ') === selector).flatMap(rule => rule.declarations))
}

describe('functional glass materials', () => {
  const browser = 'html:not([data-platform], [data-windows-titlebar]) body'
  const accessibleBrowser = 'html:not([data-platform], [data-windows-titlebar]) :is(body, body[data-ds-dark-theme])'
  const baseCss = readFileSync(new URL('../src/styles/base.css', import.meta.url), 'utf8')
  const supportPrelude = '@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))'
  const accessibilityPrelude = '@media (prefers-reduced-transparency: reduce), (prefers-contrast: more)'

  it('keeps unsupported browsers and native windows opaque until backdrop filtering is supported', () => {
    const defaults = declarations(baseCss, 'body')
    expect(defaults.get('--ui-alias-glass-sheet-fill')).toBe('var(--ui-alias-bg-layer-2)')
    expect(defaults.get('--ui-alias-glass-sidebar-fill')).toBe('var(--ui-specific-sidebar-fill)')
    expect(defaults.get('--ui-glass-backdrop-filter')).toBe('none')
    expect(defaults.get('--ui-glass-sheen')).toBe('none')
    expect(defaults.get('--ui-glass-inner-shadow')).toBe('none')
    const support = atRuleBlock(platformCss, supportPrelude)
    expect(support).toBeDefined()
    const supported = declarations(platformCss.slice(support!.start + 1, support!.end), browser)
    expect(supported.get('--ui-alias-glass-sheet-fill')).toBe('color-mix(in srgb, var(--ui-alias-bg-layer-1) 86%, transparent)')
    expect(supported.get('--ui-glass-backdrop-filter')).toBe('blur(28px) saturate(135%)')
    expect(supported.get('--ui-glass-sheen')).toContain('var(--ui-alias-glass-highlight)')
  })

  it('removes every glass effect and restores opaque fills for reduced transparency and increased contrast', () => {
    const accessibility = atRuleBlock(platformCss, accessibilityPrelude)
    expect(accessibility).toBeDefined()
    const fallback = declarations(platformCss.slice(accessibility!.start + 1, accessibility!.end), accessibleBrowser)
    expect(fallback.get('--ui-alias-glass-sheet-fill')).toBe('var(--ui-alias-bg-layer-2)')
    expect(fallback.get('--ui-alias-glass-sidebar-fill')).toBe('var(--ui-specific-sidebar-fill)')
    expect(fallback.get('--ui-menu-surface-fill')).toBe('var(--ui-alias-bg-layer-1)')
    for (const token of ['--ui-glass-backdrop-filter', '--ui-glass-sheen', '--ui-glass-inner-shadow']) {
      expect(fallback.get(token), token).toBe('none')
    }
  })

  it.each([false, true])('preserves accessibility overrides through the browser palette cascade, dark: %s', (dark) => {
    const support = atRuleBlock(platformCss, supportPrelude)!
    const accessibility = atRuleBlock(platformCss, accessibilityPrelude)!
    const contrast = atRuleBlock(platformCss, '@media (prefers-contrast: more)')!
    // These are the matching body selectors, ranked by their actual specificity.
    const ranks = new Map<string, number>([['body', 0], [browser, 2], [accessibleBrowser, 3]])
    if (dark) {
      ranks.set('body[data-ds-dark-theme]', 1)
      ranks.set(browser + '[data-ds-dark-theme]', 3)
    }
    const winners = new Map<string, { rank: number; value: string }>()
    const apply = (css: string) => {
      for (const rule of parseRules(css)) {
        const rank = ranks.get(rule.selectors.join(', '))
        if (rank === undefined) continue
        for (const [token, value] of rule.declarations) {
          if (rank >= (winners.get(token)?.rank ?? -1)) winners.set(token, { rank, value })
        }
      }
    }
    apply(platformCss.slice(0, support.end))
    apply(platformCss.slice(accessibility.start + 1, accessibility.end))
    const value = (token: string) => winners.get(token)?.value
    expect(value('--ui-menu-surface-fill')).toBe('var(--ui-alias-bg-layer-1)')
    expect(value('--ui-alias-glass-sheet-fill')).toBe('var(--ui-alias-bg-layer-2)')
    expect(value('--ui-alias-glass-sidebar-fill')).toBe('var(--ui-specific-sidebar-fill)')
    for (const token of ['--ui-glass-backdrop-filter', '--ui-glass-sheen', '--ui-glass-inner-shadow']) {
      expect(value(token), token).toBe('none')
    }
    apply(platformCss.slice(contrast.start + 1, contrast.end))
    for (const token of ['--ui-alias-label-secondary', '--ui-alias-label-tertiary', '--ui-alias-label-glass-secondary', '--ui-alias-label-glass-tertiary']) {
      expect(value(token), token).toBe('var(--ui-alias-label-primary)')
    }
    expect(value('--ui-alias-border-l2')).toBe('color-mix(in srgb, var(--ui-alias-label-primary) 60%, transparent)')
    expect(value('--ui-alias-border-l3')).toBe('var(--ui-alias-border-l2)')
  })

  it('filters only inert backing layers, never the containers of fixed-position child controls', () => {
    const sidebar = ':global(:where(html:not([data-platform], [data-windows-titlebar]))) .sidebarCol'
    const surfaces = [
      ['../../ui-settings-general/src/client/SettingsRoot.module.css', '.panel', '.panel::before', '--ui-alias-glass-sheet-fill'],
      ['../../ui-primitives/src/Modal.module.css', '.dialog', '.dialog::before', '--ui-alias-glass-sheet-fill'],
      ['../../ui-layout/src/client/AppFrame.module.css', sidebar, sidebar + '::before', '--ui-alias-glass-sidebar-fill'],
    ] as const
    for (const [path, container, backing, fill] of surfaces) {
      const css = readFileSync(new URL(path, import.meta.url), 'utf8')
      const parent = declarations(css, container)
      expect(parent.has('backdrop-filter'), container).toBe(false)
      expect(parent.has('-webkit-backdrop-filter'), container).toBe(false)
      const material = declarations(css, backing)
      expect(material.get('background'), backing).toBe(`var(${fill})`)
      expect(material.get('backdrop-filter'), backing).toBe('var(--ui-glass-backdrop-filter)')
      expect(material.get('-webkit-backdrop-filter'), backing).toBe('var(--ui-glass-backdrop-filter)')
      expect(material.get('pointer-events'), backing).toBe('none')
      expect(material.get('z-index'), backing).toBe('-1')
    }
  })

  it('keeps preset lists and tool rows unboxed and content below the toolbar opaque', () => {
    const presets = readFileSync(new URL('../../ui-agent-presets/src/client/AgentPresetsSection.module.css', import.meta.url), 'utf8')
    expect(declarations(presets, '.presetList').get('flex-direction')).toBe('column')
    expect(declarations(presets, '.presetRow').get('border-bottom')).toBe('0.5px solid var(--ui-alias-border-l2)')
    for (const selector of ['.presetList', '.presetRow', '.toolContent', '.toolList li']) {
      const row = declarations(presets, selector)
      for (const property of ['background', 'background-image', 'border-radius', 'box-shadow', 'backdrop-filter']) {
        expect(row.has(property), selector + ' ' + property).toBe(false)
      }
    }
    expect(presets).not.toMatch(/\.cards?\s*\{/)
    expect(presets).toContain('@container preset-settings (max-width: 460px)')
    const settings = readFileSync(new URL('../../ui-settings-general/src/client/SettingsRoot.module.css', import.meta.url), 'utf8')
    expect(declarations(settings, '.options').get('background')).toBe('var(--ui-alias-bg-layer-2)')
    expect(declarations(settings, '.options').has('backdrop-filter')).toBe(false)
    for (const [path, selector] of [
      ['../../ui-session-panel/src/client/TodoPanel.module.css', '.root'],
      ['../../ui-goal/src/client/GoalBar.module.css', '.bar'],
    ]) {
      const source = readFileSync(new URL(path!, import.meta.url), 'utf8')
      expect(source).not.toContain('--game-agent-composer-')
      expect(source).not.toContain('backdrop-filter:')
      const content = declarations(source, selector!)
      expect(content.has('box-shadow')).toBe(false)
      expect(content.has('background')).toBe(false)
    }
  })
})

/**
 * Rules pairing an lv/elevation box-shadow with a neutral-border-token border.
 * @param css - stylesheet text.
 * @returns the offending selectors, in source order.
 */
function neutralBordersBesideElevation(css: string): string[] {
  return parseRules(css)
    .filter(rule => rule.declarations
      .some(([property, value]) => property === 'box-shadow' && ELEVATED_SHADOW.test(value)))
    .filter(rule => rule.declarations.some(([property, value]) =>
      property.startsWith('border') && !property.startsWith('border-radius') && NEUTRAL_BORDER.test(value)))
    .map(rule => rule.selectors.join(', '))
}

describe('elevated surfaces carry no neutral border', () => {
  it('rejects a rule that pairs the shadow with a neutral border', () => {
    expect(neutralBordersBesideElevation(
      '.a { box-shadow: var(--ui-elevation-panel); border: 0.5px solid var(--ui-alias-border-l2); }',
    )).toEqual(['.a'])
    expect(neutralBordersBesideElevation(
      '.a { box-shadow: var(--ui-elevation-panel); border: 0; }',
    )).toEqual([])
  })

  it('never pairs an lv/elevation shadow with a neutral border token under packages/', () => {
    // A 1px border beside the elevation stroke double-draws the outline and
    // shifts layout by the border width; the hairline belongs to the shadow.
    const paired = packageStylesheets().flatMap(file =>
      neutralBordersBesideElevation(readFileSync(file, 'utf8'))
        .map(selectors => `${file} ${selectors}`))
    expect(paired).toEqual([])
  })
})

/** Border properties that carry a width in their shorthand. */
const BORDER_EDGE = /^border(?:-top|-bottom|-left|-right)?$/

/**
 * Solid neutral-token borders wider than the 0.5px hairline. The width test is
 * lexical and order-sensitive: `border: solid 0.5px …` would be reported (a
 * loud false positive to normalize), while split `border-width`/`border-color`
 * declarations fall outside BORDER_EDGE and are not seen; no sheet under test
 * writes either form.
 * @param css - stylesheet text.
 * @param exempt - `<selector> <property>` pairs allowed to keep their width.
 * @returns the offending `<selectors> <property>: <value>` lines, in source order.
 */
function wideNeutralBorders(css: string, exempt: Set<string> = new Set()): string[] {
  const wide: string[] = []
  for (const rule of parseRules(css)) {
    for (const [property, value] of rule.declarations) {
      if (!BORDER_EDGE.test(property)) continue
      if (!value.includes('solid') || !NEUTRAL_BORDER.test(value)) continue
      if (value.startsWith('0.5px ')) continue
      if (rule.selectors.some(selector => exempt.has(selector))) continue
      wide.push(`${rule.selectors.join(', ')} ${property}: ${value}`)
    }
  }
  return wide
}

/** Centered, zero-blur inset strokes with literal widths and neutral border colors. */
function wideNeutralInsetShadows(css: string): string[] {
  return parseRules(css).flatMap(rule => rule.declarations
    .filter(([property, value]) => property === 'box-shadow'
      && [...value.matchAll(/\binset\s+(?:0(?:px)?\s+){3}(\d*\.?\d+)([a-z%]+)\s+var\(--ui-alias-border-[\w-]+\)/g)]
        .some(([, width, unit]) => unit !== 'px' || Number(width) > 0.5))
    .map(([property, value]) => `${rule.selectors.join(', ')} ${property}: ${value}`))
}

/**
 * Filled divider lines (a border-token background on a 1px-tall or 1px-wide
 * box) that keep the pre-hairline weight.
 * @param css - stylesheet text.
 * @returns the offending `<selectors> <property>: <value>` lines, in source order.
 */
function wideFilledDividers(css: string): string[] {
  const wide: string[] = []
  for (const rule of parseRules(css)) {
    const paintsLine = rule.declarations.some(([property, value]) =>
      (property === 'background' || property === 'background-color') && NEUTRAL_BORDER.test(value))
    if (!paintsLine) continue
    for (const [property, value] of rule.declarations) {
      if ((property === 'height' || property === 'width') && value === '1px') {
        wide.push(`${rule.selectors.join(', ')} ${property}: ${value}`)
      }
    }
  }
  return wide
}

describe('neutral solid borders are hairlines', () => {
  /**
   * Spinner ring tracks, keyed `<basename> <selector>`: the border is the
   * drawn graphic (a rotating ring), not an outline, so it keeps its width.
   */
  const RING_TRACKS = new Set([
    'boot-page.module.css .spinner',
  ])

  it('rejects a wide neutral border and a wide filled divider', () => {
    expect(wideNeutralBorders('.a { border: 1px solid var(--ui-alias-border-l2); }'))
      .toEqual(['.a border: 1px solid var(--ui-alias-border-l2)'])
    expect(wideNeutralBorders('.a { border: 0.5px solid var(--ui-alias-border-l2); }')).toEqual([])
    expect(wideFilledDividers('.a { background: var(--ui-alias-border-l2); height: 1px; }'))
      .toEqual(['.a height: 1px'])
    expect(wideFilledDividers('.a { background: var(--ui-alias-border-l2); height: 0.5px; }')).toEqual([])
  })

  it('draws every solid neutral-token border at 0.5px under packages/', () => {
    // Buttons, inputs, cards, and separators share the hairline weight;
    // dashed affordances and state-colored borders are out of scope.
    const wide = packageStylesheets().flatMap((file) => {
      const base = basename(file)
      const exempt = new Set([...RING_TRACKS]
        .filter(track => track.startsWith(`${base} `))
        .map(track => track.slice(base.length + 1)))
      return wideNeutralBorders(readFileSync(file, 'utf8'), exempt)
        .map(line => `${file} ${line}`)
    })
    expect(wide).toEqual([])
  })

  it('rejects thick neutral inset strokes while allowing hairlines and state colors', () => {
    expect(wideNeutralInsetShadows('.a { box-shadow: inset 0 0 0 1px var(--ui-alias-border-l2); }'))
      .toEqual(['.a box-shadow: inset 0 0 0 1px var(--ui-alias-border-l2)'])
    expect(wideNeutralInsetShadows('.a { box-shadow: inset 0 0 0 1em var(--ui-alias-border-l2); }'))
      .toEqual(['.a box-shadow: inset 0 0 0 1em var(--ui-alias-border-l2)'])
    expect(wideNeutralInsetShadows('.a { box-shadow: inset 0px 0px 0px 0.5px var(--ui-alias-border-l2); }')).toEqual([])
    expect(wideNeutralInsetShadows('.a { box-shadow: inset 0 0 0 var(--game-agent-hairline-width, 0.5px) var(--ui-alias-border-l2); }')).toEqual([])
    expect(wideNeutralInsetShadows('.a { box-shadow: inset 0 0 0 2px var(--ui-alias-state-business-primary); }')).toEqual([])
    expect(wideNeutralInsetShadows('.a { box-shadow: inset 0 0 0 0.5px var(--ui-alias-border-l2), inset 0 0 0 2px var(--ui-alias-border-l3); }'))
      .toEqual(['.a box-shadow: inset 0 0 0 0.5px var(--ui-alias-border-l2), inset 0 0 0 2px var(--ui-alias-border-l3)'])
  })

  it('keeps literal neutral inset strokes at or below 0.5px under packages/', () => {
    const wide = packageStylesheets().flatMap(file =>
      wideNeutralInsetShadows(readFileSync(file, 'utf8')).map(line => `${file} ${line}`))
    expect(wide).toEqual([])
  })

  it('draws every filled divider line at 0.5px under packages/', () => {
    // A separator drawn as a filled box — 1px tall or wide with a border-token
    // background (menu separators, the conversation header seam, markdown hr,
    // vertical rails) — is the same hairline as a border. Visually-hidden 1px
    // clip boxes carry no border-token background and stay exempt.
    const wide = packageStylesheets().flatMap(file =>
      wideFilledDividers(readFileSync(file, 'utf8')).map(line => `${file} ${line}`))
    expect(wide).toEqual([])
  })
})
