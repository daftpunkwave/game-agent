// @vitest-environment jsdom

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { RunningIndicator } from '../src/client/chat/RunningIndicator.tsx'

afterEach(cleanup)

describe('RunningIndicator', () => {
  it('renders a decorative currentColor ring and arc without inline styles or raster assets', () => {
    const view = render(<RunningIndicator />)
    const icon = view.container.firstElementChild!
    expect(icon.tagName).toBe('SPAN')
    expect(icon.getAttribute('aria-hidden')).toBe('true')
    const svg = icon.querySelector('svg')!
    expect(icon.children).toEqual(expect.objectContaining({ length: 1 }))
    expect(svg.getAttribute('viewBox')).toBe('0 0 16 16')
    expect(svg.querySelector('circle')?.getAttribute('stroke')).toBe('currentColor')
    expect(svg.querySelector('path')?.getAttribute('stroke')).toBe('currentColor')
    expect(view.container.querySelector('img, [style]')).toBeNull()
  })

  it('turns the arc only when the reader allows motion', () => {
    const css = readFileSync(resolve(import.meta.dirname, '../src/client/chat/ChatView.module.css'), 'utf8')
    const guarded = /@media \(prefers-reduced-motion: no-preference\) \{\s*\.runningArc \{\s*animation: chat-running-turn/.test(css)
    expect(guarded).toBe(true)
    expect(css.match(/animation: chat-running-turn/g)).toHaveLength(1)
  })
})
