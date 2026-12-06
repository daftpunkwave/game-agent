/** Conversation navigation spacing preserves the right-pane header alignment. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('../src/client/skeleton/ConversationRoot.module.css', import.meta.url), 'utf8')

describe('conversation header geometry', () => {
  it('aligns the creation typography and draft toolbar to the shared inset', () => {
    const hero = readFileSync(new URL('../src/client/skeleton/HeroShell.module.css', import.meta.url), 'utf8')
    const input = readFileSync(new URL('../src/client/skeleton/InputBar.module.css', import.meta.url), 'utf8')
    const heading = hero.match(/\.headline\s*\{([^}]*)\}/)?.[1]
    expect(heading).toContain('font-size: var(--ui-font-xl-24-font-size)')
    expect(heading).toContain('line-height: var(--ui-font-xl-24-line-height)')
    expect(heading).toContain('font-weight: var(--ui-font-weight-heading)')
    expect(hero.match(/\.root\s*\{([^}]*)\}/)?.[1]).toContain('padding: 0 var(--game-agent-composer-side-clearance);')
    expect(input).toContain('.hero .input {\n  min-height: 76px;\n  padding-inline-start: var(--ui-space-4);\n  padding-inline-end: var(--ui-space-3);')
    expect(input).toContain('.hero .placeholder {\n  inset-inline-start: var(--ui-space-4);\n  inset-inline-end: var(--ui-space-3);')
    expect(input).toContain('.hero .row {\n  padding: var(--ui-space-2) var(--ui-space-4) var(--ui-space-4);')
  })

  it('removes the extra tab inset only in narrow Web windows', () => {
    const narrow = /@media \(max-width: 767px\) \{([\s\S]*?)\n\}/.exec(css)?.[1]
    expect(narrow).toContain(':global(html:not([data-platform])) .tabs')
    expect(narrow).toContain('padding-left: 0')
  })

  it('keeps the single-line header at the shared 76px height', () => {
    expect(css.match(/\.header\s*\{([^}]*)\}/)?.[1]).toContain('min-height: 76px')
    expect(css.match(/\.viewTabs\s*\{([^}]*)\}/)?.[1]).toContain('min-height: 25px')
    // The tab's 35px press target sits 10px above its 25px row through a negative top margin.
    expect(css.match(/\.tab\s*\{([^}]*)\}/)?.[1]).toContain('min-height: 35px')
    expect(css.match(/\.tab\s*\{([^}]*)\}/)?.[1]).toContain('margin: -10px calc(-1 * var(--game-agent-tab-hit-inline)) 0')
    expect(css.match(/\.tab\s*\{([^}]*)\}/)?.[1]).toContain('padding: 10px var(--game-agent-tab-hit-inline) 9px')
  })

  it('clips overflowing title actions and fades them inside the gap before the next control', () => {
    const cluster = css.match(/\.titleCluster\s*\{([^}]*)\}/)?.[1]
    expect(cluster).toContain('overflow: clip')
    expect(cluster).toContain('--title-cluster-fade: 20px')
    expect(cluster).toContain('margin: -4px calc(-1 * var(--title-cluster-fade)) -4px -4px')
    expect(cluster).toContain('padding: 4px var(--title-cluster-fade) 4px 4px')
    expect(cluster).toContain('mask-image: linear-gradient(to left, transparent calc(0.3 * var(--title-cluster-fade)), #000 var(--title-cluster-fade))')
    expect(css.match(/^\.headerUtilities\s*\{([^}]*)\}/m)?.[1]).toContain('margin-left: 20px')
    expect(css.match(/\.titleCluster:has\(\+ \.headerUtilities:empty\)\s*\{([^}]*)\}/)?.[1]).toContain('--title-cluster-fade: 8px')
    expect(css.match(/^\.headerCorner\s*\{([^}]*)\}/m)?.[1]).toContain('margin-left: 8px')
  })

  it('uses 32px between view labels without changing the action gap', () => {
    expect(css.match(/\.viewTabs\s*\{([^}]*)\}/)?.[1]).toContain('gap: 32px')
    expect(css.match(/\.tabs\s*\{([^}]*)\}/)?.[1]).toContain('gap: 16px 20px')
  })
})
