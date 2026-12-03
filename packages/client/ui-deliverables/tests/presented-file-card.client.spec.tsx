// @vitest-environment jsdom
/** Explicit file actions preserve their destination, availability, and independent failure state. */
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { contextMenuHook, makeTranslate } from '@game-agent/client-test-runtime'
import { NativeFileActions, PresentedFileCard } from '../src/client/PresentedFileCard.tsx'
import { en, zh } from '../src/client/locales.ts'

afterEach(cleanup)

it.each([en, zh])('provides local native actions without an external action plugin', async (dictionary) => {
  const onAction = vi.fn(async () => ({ kind: 'opened' as const }))
  const props = { actionUrl: 'api/present.open?sessionId=viewed&seq=4&index=1', available: true, pending: false,
    onAction, t: makeTranslate(dictionary) }
  const view = render(<NativeFileActions {...props} />)
  fireEvent.click(view.getByRole('button', { name: dictionary['presented.openOnHost'] }))
  expect(onAction).toHaveBeenCalledExactlyOnceWith('open')
  fireEvent.click(view.getByRole('button', { name: dictionary['presented.revealOnHost'] }))
  expect(onAction).toHaveBeenLastCalledWith('reveal')
  view.rerender(<NativeFileActions {...props} pending />)
  expect(view.getAllByRole('button').every(button => button.hasAttribute('disabled'))).toBe(true)
  view.rerender(<NativeFileActions {...props} available={false} />)
  expect(view.queryAllByRole('button')).toEqual([])
})
const props = () => {
  const onMenu = vi.fn()
  return {
    cwd: undefined,
    file: { path: 'out/report.pdf', description: 'Final report', seq: 4, index: 1 },
    host: { name: 'remote-desktop', available: true, fileManager: 'finder' as const },
    phase: undefined,
    onPreview: vi.fn(),
    onMenu, contextMenuProps: contextMenuHook((_target, point) => { onMenu(point) })()
      .getTriggerProps({ kind: 'image', value: { url: 'unused' } }),
    actions: <button type="button">Native file action</button>,
    t: makeTranslate(en),
  }
}
it('localizes reveal failures and restores the description when progress clears', () => {
  const p = props()
  const view = render(<PresentedFileCard {...p} phase="revealError" t={makeTranslate(zh)} />)
  expect(view.getByText(zh['presented.revealError'])).toBeTruthy()
  view.rerender(<PresentedFileCard {...p} />)
  expect(view.getByText(p.file.description)).toBeTruthy()
  expect(view.queryByRole('status')).toBeNull()
})


it('shows the basename while retaining the full location for hover and actions', () => {
  const p = props()
  const path = '/work/reports/result.pdf'
  const view = render(<PresentedFileCard {...p} cwd="/work" file={{ ...p.file, path }} />)
  expect(view.getByTitle(path)).toBeTruthy()
  expect(view.getByText('result.pdf')).toBeTruthy()
  view.rerender(<PresentedFileCard {...p} cwd="/work" />)
  expect(view.getByTitle('/work/out/report.pdf')).toBeTruthy()
  expect(view.getByText('report.pdf')).toBeTruthy()
})

it.each([
  ['Quarterly summary (.pdf)', 'Quarterly summary'],
  ['季度总结（PDF）', '季度总结'],
] as const)('omits a trailing parenthesized file suffix from %s', (description, expected) => {
  const p = props()
  const view = render(<PresentedFileCard {...p} file={{ ...p.file, description }} />)
  expect(view.getByText(expected)).toBeTruthy()
  expect(view.queryByText(description)).toBeNull()
})

it.each([
  ['  Report  (.pdf)\t\n', 'Report'],
  ['Report (first) (.pdf)', 'Report (first)'],
  ['Report ((.pdf))', 'Report ((.pdf))'],
  ['Report (nested(.pdf)', 'Report (nested'],
  ['Report （outer（PDF））', 'Report （outer（PDF））'],
  ['Report （ASCII (.pdf)）', 'Report'],
  ['Report (fullwidth（PDF）)', 'Report'],
  ['Report（PDF） text', 'Report（PDF） text'],
  ['Report (unclosed', 'Report (unclosed'],
  ['Report (.pdf))', 'Report (.pdf))'],
  ['Report （PDF)', 'Report （PDF)'],
  ['Report (PDF）', 'Report (PDF）'],
  ['Report ()', 'Report'],
  ['Report （）', 'Report'],
  ['  ', 'PDF'],
  ['(.pdf)', 'PDF'],
  ['（PDF）', 'PDF'],
  ['Report\n(.pdf)', 'Report'],
  ['Report(\ntext\n)', 'Report'],
])('preserves suffix boundaries and fallback for %j', (description, expected) => {
  const p = props()
  const view = render(<PresentedFileCard {...p} file={{ ...p.file, description }} />)
  expect(view.container.querySelector('[data-presented-description] > span')?.textContent).toBe(expected)
})

it.each([2_048, 4_096, 8_192])('keeps an unmatched suffix after %i spaces without truncating the description', (size) => {
  const p = props()
  const description = `Report${' '.repeat(size)}(unclosed`
  const view = render(<PresentedFileCard {...p} file={{ ...p.file, description }} />)
  expect(view.container.querySelector('[data-presented-description] > span')?.textContent).toBe(description)
})


it.each([en, zh])('distinguishes directory-only progress and errors in each locale', (dictionary) => {
  const p = { ...props(), t: makeTranslate(dictionary) }
  const view = render(<PresentedFileCard {...p} phase="revealing" />)
  expect(view.getByText(dictionary['presented.revealing'])).toBeTruthy()
  view.rerender(<PresentedFileCard {...p} phase="revealing" host={{ ...p.host, fileManager: 'directory' }} />)
  expect(view.getByText(dictionary['presented.directoryOpening'])).toBeTruthy()
  view.rerender(<PresentedFileCard {...p} phase="revealError" host={{ ...p.host, fileManager: 'directory' }} />)
  expect(view.getByText(dictionary['presented.directoryError'])).toBeTruthy()
})


it('renders the supplied action independently from the card preview', () => {
  const p = props()
  const native = vi.fn()
  const view = render(<PresentedFileCard {...p} actions={<button type="button" onClick={native}>Native file action</button>} />)
  fireEvent.click(view.getByRole('button', { name: 'Native file action' }))
  expect(native).toHaveBeenCalledOnce()
  expect(p.onPreview).not.toHaveBeenCalled()
  fireEvent.contextMenu(view.getByRole('button', { name: 'Preview out/report.pdf in sidebar' }), { clientX: 26, clientY: 37 })
  expect(p.onMenu).toHaveBeenCalledWith({ x: 26, y: 37 })
  fireEvent.click(view.getByRole('button', { name: 'Preview out/report.pdf in sidebar' }))
  expect(p.onPreview).toHaveBeenCalledOnce()
})
