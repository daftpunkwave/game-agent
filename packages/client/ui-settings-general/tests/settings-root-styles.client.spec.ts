/** Settings carrier geometry is independent of contributed launcher markup. */
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const css = readFileSync(new URL('../src/client/SettingsRoot.module.css', import.meta.url), 'utf8')
const documentCss = readFileSync(new URL('../src/client/SettingsDocumentAction.module.css', import.meta.url), 'utf8')
const browser = ':global(:where(html:not([data-platform], [data-windows-titlebar])))'

/** Read one exact selector without blending browser and native rules. */
function declarations(selector: string, source = css): Map<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const body = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(source.replace(/\/\*[\s\S]*?\*\//g, ''))?.[1] ?? ''
  return new Map(body.split(';').filter(part => part.includes(':')).map(part => {
    const colon = part.indexOf(':')
    return [part.slice(0, colon).trim(), part.slice(colon + 1).trim()]
  }))
}

it('keeps the browser header continuous with the opaque content rather than revealing a bright glass band', () => {
  const header = declarations(`${browser} .header`)
  expect(header.get('background')).toBe(declarations('.options').get('background'))
  expect(header.get('background')).toBe('var(--ui-alias-bg-layer-2)')
  expect(header.has('backdrop-filter')).toBe(false)
  expect(header.has('background-image')).toBe(false)
  expect(declarations('.header').has('background')).toBe(false)
  expect(declarations('.navTitle').has('background')).toBe(false)
})

it('coordinates the browser document and close controls without changing native chrome', () => {
  expect(declarations(`${browser} .header`).get('gap')).toBe('var(--ui-space-3)')
  expect(declarations(`${browser} .header .close`).get('background')).toBe('transparent')
  expect(declarations(`${browser} .header .close`).get('color')).toBe('var(--ui-alias-label-secondary)')
  const action = declarations(`${browser} .action .control`, documentCss)
  expect(action.get('height')).toBe(declarations('.close').get('height'))
  expect(action.get('height')).toBe('32px')
  expect(action.get('box-shadow')).toBe('none')
  expect(action.get('border-radius')).toBe(declarations('.close').get('border-radius'))
  expect(action.get('color')).toBe('var(--ui-alias-label-secondary)')
  expect(declarations('.control', documentCss).size).toBe(0)
})

it('keeps the narrow browser title and header on the same content ground', () => {
  const narrow = css.slice(css.indexOf('@media (max-width: 767px)'))
  const title = declarations(":global(html:not([data-windows-titlebar]):not([data-platform='darwin'])) .navTitle", narrow)
  expect(title.get('background')).toBe('var(--ui-alias-bg-layer-2)')
})

it('keeps the local Settings launcher full-width without inspecting account state', () => {
  expect(css).toMatch(/\.triggerRow\s*\{[^}]*width: 100%;[^}]*margin: 4px 0;/)
  expect(css).not.toContain('data-signed-out')
  expect(css).toMatch(/\.triggerRow\.railRow\s*\{[^}]*width: 36px;/)
})

it('keeps touch hit targets after the base and narrow-layout rules and provides close hover feedback', () => {
  const touch = css.indexOf('@media (pointer: coarse)')
  expect(touch).toBeGreaterThan(css.indexOf('.close {'))
  expect(touch).toBeGreaterThan(css.indexOf('@media (max-width: 767px)'))
  const overrides = css.slice(touch, css.indexOf('/* Visually-hidden', touch))
  expect(overrides).toContain('.navCell { min-height: var(--ui-control-height-touch); }')
  expect(overrides).toContain('.close { width: var(--ui-control-height-touch); height: var(--ui-control-height-touch); }')
  expect(css).toMatch(/\.close:hover\s*\{[^}]*background-color: var\(--ui-alias-interactive-bg-active\);/)
})

it('retains the centered viewport-bounded Settings panel with independent navigation', () => {
  expect(css).toMatch(/\.overlay\s*\{[^}]*justify-content: center;/)
  expect(css).toMatch(/\.panel\s*\{[^}]*grid-template-columns: 196px minmax\(0, 1fr\);/)
  expect(css).toMatch(/\.panel\s*\{[^}]*width: 880px;/)
  expect(css).toMatch(/\.panel\s*\{[^}]*height: min\(640px, calc\(100dvh/)
  expect(css).toContain('@media (prefers-reduced-motion: reduce)')
  expect(css).toMatch(/\.navList\s*\{[^}]*overflow-y: auto;/)
  expect(css).toMatch(/\.options\s*\{[^}]*overflow-y: auto;/)
})
