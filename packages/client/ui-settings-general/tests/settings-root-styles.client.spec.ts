/** Settings carrier geometry is independent of contributed launcher markup. */
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const css = readFileSync(new URL('../src/client/SettingsRoot.module.css', import.meta.url), 'utf8')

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
