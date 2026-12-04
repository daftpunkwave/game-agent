// @vitest-environment jsdom
/** A field-list chunk that fails to load leaves the verbatim frontmatter and the Markdown body visible. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { makeTranslate } from '@game-agent/client-test-runtime'
import { MarkdownBody, type MarkdownBodyProps } from '../src/client/markdown/MarkdownBody.tsx'
import { en } from '../src/client/markdown/locales.ts'

vi.mock('../src/client/markdown/frontmatter-fields.tsx', () => {
  throw new Error('chunk unavailable')
})

afterEach(cleanup)

describe('MarkdownBody frontmatter chunk failure', () => {
  it('keeps the verbatim frontmatter and the body', async () => {
    const text = '---\nname: pdf\n---\n# Body'
    const signal = new AbortController().signal
    const view = render(<MarkdownBody {...{
      resourceAddress: 'game-agent-resource://file/session/markdown/SKILL.md', wrap: false, t: makeTranslate(en),
      content: { kind: 'text', text, pages: [{ offset: 1, text, lines: 4 }], eof: true },
      useResource: () => ({ status: 'loading', value: undefined, failure: undefined }),
      useTabInfo: () => ({ tab: { signal } }),
      readImage: vi.fn(), addResource: vi.fn(), setResources: vi.fn(),
    } as MarkdownBodyProps} />)
    await vi.waitFor(() => { expect(view.container.querySelector('[data-document-frontmatter] pre')?.textContent).toBe('name: pdf') })
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(view.container.querySelector('[data-document-frontmatter] pre')?.textContent).toBe('name: pdf')
    expect(view.getByRole('heading', { name: 'Body' })).toBeDefined()
  })
})
