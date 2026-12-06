// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, createEvent, fireEvent, render } from '@testing-library/react'
import { Toast } from '../src/Toast.tsx'

afterEach(cleanup)

describe('Toast', () => {
  it('announces success without interrupting other content', () => {
    const view = render(<Toast text="Preset saved" tone="success" onDone={vi.fn()} />)
    expect(view.getByRole('status').getAttribute('aria-atomic')).toBe('true')
    expect(view.queryByRole('alert')).toBeNull()
  })

  it('supports localized dismissal and completes only once', () => {
    vi.useFakeTimers()
    try {
      const onDone = vi.fn()
      const view = render(<Toast text="Could not save" closeLabel="Dismiss notification" onDone={onDone} />)
      fireEvent.click(view.getByRole('button', { name: 'Dismiss notification' }))
      expect(onDone).toHaveBeenCalledOnce()
      act(() => { vi.advanceTimersByTime(10_000) })
      expect(onDone).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })

  it('pauses the remaining lifetime while the pointer reads an interactive notice', () => {
    vi.useFakeTimers()
    try {
      const onDone = vi.fn()
      const view = render(<Toast text="Saved" closeLabel="Dismiss notification" onDone={onDone} />)
      const banner = view.getByRole('alert')
      act(() => { vi.advanceTimersByTime(1000) })
      fireEvent.pointerEnter(banner)
      expect(banner.style.animationPlayState).toBe('paused')
      act(() => { vi.advanceTimersByTime(10_000) })
      expect(onDone).not.toHaveBeenCalled()
      fireEvent.pointerLeave(banner)
      expect(banner.style.animationPlayState).toBe('running')
      act(() => { vi.advanceTimersByTime(2999) })
      expect(onDone).not.toHaveBeenCalled()
      act(() => { vi.advanceTimersByTime(1) })
      expect(onDone).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })

  it('ignores touch entry and exit while a mouse continues hovering over the notice', () => {
    vi.useFakeTimers()
    try {
      const onDone = vi.fn()
      const view = render(<Toast text="Saved" closeLabel="Dismiss notification" onDone={onDone} />)
      const banner = view.getByRole('alert')
      const pointer = (kind: 'pointerOver' | 'pointerOut', pointerType: 'mouse' | 'touch'): void => {
        // jsdom lacks PointerEvent; preserve the public pointer type on its fallback event.
        const event = createEvent[kind](banner, { relatedTarget: document.body })
        Object.defineProperty(event, 'pointerType', { value: pointerType })
        fireEvent(banner, event)
      }
      pointer('pointerOver', 'touch')
      pointer('pointerOut', 'touch')
      expect(banner.style.animationPlayState).toBe('running')
      act(() => { vi.advanceTimersByTime(1000) })
      pointer('pointerOver', 'mouse')
      expect(banner.style.animationPlayState).toBe('paused')
      pointer('pointerOver', 'touch')
      pointer('pointerOut', 'touch')
      expect(banner.style.animationPlayState).toBe('paused')
      act(() => { vi.advanceTimersByTime(10_000) })
      expect(onDone).not.toHaveBeenCalled()
      pointer('pointerOut', 'mouse')
      expect(banner.style.animationPlayState).toBe('running')
      act(() => { vi.advanceTimersByTime(2999) })
      expect(onDone).not.toHaveBeenCalled()
      act(() => { vi.advanceTimersByTime(1) })
      expect(onDone).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps action focus paused when the pointer leaves or focus moves within the notice', () => {
    vi.useFakeTimers()
    try {
      const onDone = vi.fn()
      const view = render(<Toast text="Archived" actions={[{ label: 'Undo', onClick: vi.fn() }]}
        closeLabel="Dismiss notification" onDone={onDone} />)
      const banner = view.getByRole('alert')
      const undo = view.getByRole('button', { name: 'Undo' })
      const close = view.getByRole('button', { name: 'Dismiss notification' })
      act(() => { vi.advanceTimersByTime(1000) })
      fireEvent.pointerEnter(banner)
      act(() => { undo.focus() })
      fireEvent.pointerLeave(banner)
      expect(banner.style.animationPlayState).toBe('paused')
      act(() => { vi.advanceTimersByTime(10_000) })
      expect(onDone).not.toHaveBeenCalled()
      act(() => { close.focus() })
      expect(document.activeElement).toBe(close)
      expect(banner.style.animationPlayState).toBe('paused')
      act(() => { vi.advanceTimersByTime(10_000) })
      expect(onDone).not.toHaveBeenCalled()
      act(() => { close.blur() })
      expect(banner.style.animationPlayState).toBe('running')
      act(() => { vi.advanceTimersByTime(3000) })
      expect(onDone).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ['removed', null],
    ['localized', 'Restore'],
  ] as const)('resumes the remaining lifetime when the focused action is %s', (_change, nextLabel) => {
    vi.useFakeTimers()
    try {
      const first = vi.fn()
      const latest = vi.fn()
      const view = render(<Toast text="Archived" actions={[{ label: 'Undo', onClick: vi.fn() }]}
        closeLabel="Dismiss notification" onDone={first} />)
      const banner = view.getByRole('alert')
      const undo = view.getByRole('button', { name: 'Undo' })
      act(() => { vi.advanceTimersByTime(1000); undo.focus() })
      expect(document.activeElement).toBe(undo)
      expect(banner.style.animationPlayState).toBe('paused')
      act(() => { vi.advanceTimersByTime(10_000) })
      view.rerender(<Toast text="Archived"
        actions={nextLabel === null ? [] : [{ label: nextLabel, onClick: vi.fn() }]}
        closeLabel="Dismiss notification" onDone={latest} />)
      expect(view.getByRole('alert')).toBe(banner)
      expect(document.activeElement).toBe(document.body)
      expect(banner.style.animationPlayState).toBe('running')
      act(() => { vi.advanceTimersByTime(2999) })
      expect(first).not.toHaveBeenCalled()
      expect(latest).not.toHaveBeenCalled()
      act(() => { vi.advanceTimersByTime(1) })
      expect(first).not.toHaveBeenCalled()
      expect(latest).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ['forward', 60_000],
    ['backward', -60_000],
  ] as const)('preserves both remaining clocks when the wall clock jumps %s', (_direction, offset) => {
    vi.useFakeTimers()
    try {
      const onDone = vi.fn()
      const view = render(<Toast text="Saved" closeLabel="Dismiss notification" onDone={onDone} />)
      const banner = view.getByRole('alert')
      act(() => { vi.advanceTimersByTime(1000) })
      const monotonicTime = performance.now()
      vi.setSystemTime(Date.now() + offset)
      expect(performance.now()).toBe(monotonicTime)
      fireEvent.pointerEnter(banner)
      expect(banner.style.animationPlayState).toBe('paused')
      act(() => { vi.advanceTimersByTime(10_000) })
      expect(onDone).not.toHaveBeenCalled()
      expect(banner.style.getPropertyValue('--game-agent-toast-hold')).toBe('3000ms')
      fireEvent.pointerLeave(banner)
      expect(banner.style.animationPlayState).toBe('running')
      act(() => { vi.advanceTimersByTime(2999) })
      expect(onDone).not.toHaveBeenCalled()
      act(() => { vi.advanceTimersByTime(1) })
      expect(onDone).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    { holdMs: 6000, remainingMs: 6000 },
    { holdMs: 1000, remainingMs: 1000 },
  ])('preserves elapsed active time when the hold changes to $holdMs ms', ({ holdMs, remainingMs }) => {
    vi.useFakeTimers()
    try {
      const onDone = vi.fn()
      const view = render(<Toast text="Saved" holdMs={3000} onDone={onDone} />)
      const banner = view.getByRole('alert')
      act(() => { vi.advanceTimersByTime(1000) })
      view.rerender(<Toast text="Saved" holdMs={holdMs} onDone={onDone} />)
      expect(view.getByRole('alert')).toBe(banner)
      expect(banner.style.getPropertyValue('--game-agent-toast-hold')).toBe(`${String(holdMs)}ms`)
      expect(banner.style.animationPlayState).toBe('running')
      act(() => { vi.advanceTimersByTime(remainingMs - 1) })
      expect(onDone).not.toHaveBeenCalled()
      act(() => { vi.advanceTimersByTime(1) })
      expect(onDone).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    { holdMs: 6000, remainingMs: 6000 },
    { holdMs: 1000, remainingMs: 1000 },
  ])('excludes paused time when the hold changes to $holdMs ms', ({ holdMs, remainingMs }) => {
    vi.useFakeTimers()
    try {
      const onDone = vi.fn()
      const view = render(<Toast text="Saved" holdMs={3000} closeLabel="Dismiss notification" onDone={onDone} />)
      const banner = view.getByRole('alert')
      act(() => { vi.advanceTimersByTime(1000) })
      fireEvent.pointerEnter(banner)
      act(() => { vi.advanceTimersByTime(10_000) })
      view.rerender(<Toast text="Saved" holdMs={holdMs} closeLabel="Dismiss notification" onDone={onDone} />)
      expect(view.getByRole('alert')).toBe(banner)
      expect(banner.style.getPropertyValue('--game-agent-toast-hold')).toBe(`${String(holdMs)}ms`)
      expect(banner.style.animationPlayState).toBe('paused')
      act(() => { vi.advanceTimersByTime(10_000) })
      expect(onDone).not.toHaveBeenCalled()
      fireEvent.pointerLeave(banner)
      expect(banner.style.animationPlayState).toBe('running')
      act(() => { vi.advanceTimersByTime(remainingMs - 1) })
      expect(onDone).not.toHaveBeenCalled()
      act(() => { vi.advanceTimersByTime(1) })
      expect(onDone).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })

  it('completes an already elapsed shorter lifetime without restarting the notice', () => {
    vi.useFakeTimers()
    try {
      const onDone = vi.fn()
      const view = render(<Toast text="Saved" holdMs={3000} onDone={onDone} />)
      const banner = view.getByRole('alert')
      act(() => { vi.advanceTimersByTime(2500) })
      view.rerender(<Toast text="Saved" holdMs={1000} onDone={onDone} />)
      expect(view.getByRole('alert')).toBe(banner)
      act(() => { vi.advanceTimersByTime(0) })
      expect(onDone).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not complete twice when the hold changes after dismissal', () => {
    vi.useFakeTimers()
    try {
      const onDone = vi.fn()
      const view = render(<Toast text="Saved" holdMs={3000} closeLabel="Dismiss notification" onDone={onDone} />)
      fireEvent.click(view.getByRole('button', { name: 'Dismiss notification' }))
      expect(onDone).toHaveBeenCalledOnce()
      view.rerender(<Toast text="Saved" holdMs={6000} closeLabel="Dismiss notification" onDone={onDone} />)
      act(() => { vi.advanceTimersByTime(10_000) })
      expect(onDone).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })

  it('announces its text and reports done after the hold-and-fade lifetime', () => {
    vi.useFakeTimers()
    try {
      const onDone = vi.fn()
      const view = render(<Toast text="最多添加 50 张图片" icon={<svg data-testid="icon" />} onDone={onDone} />)
      const banner = view.getByRole('alert')
      expect(banner.textContent).toContain('最多添加 50 张图片')
      expect(view.getByTestId('icon')).toBeTruthy()
      vi.advanceTimersByTime(3999)
      expect(onDone).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(onDone).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('holds for the owner\'s window and hands the stylesheet the same value', () => {
    vi.useFakeTimers()
    try {
      const onDone = vi.fn()
      const view = render(<Toast text="切换失败" holdMs={6000} onDone={onDone} />)
      // One value drives both, so a banner can never unmount mid-fade: the
      // timer waits the hold plus the fade, and the stylesheet delays the
      // fade by the same hold.
      expect(view.getByRole('alert').style.getPropertyValue('--game-agent-toast-hold')).toBe('6000ms')
      vi.advanceTimersByTime(6999)
      expect(onDone).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(onDone).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps its original expiry across rerenders and calls the latest completion handler', () => {
    vi.useFakeTimers()
    try {
      const first = vi.fn()
      const latest = vi.fn()
      const view = render(<Toast text="archived" onDone={first} />)
      vi.advanceTimersByTime(1000)
      view.rerender(<Toast text="archived" onDone={latest} />)
      vi.advanceTimersByTime(2999)
      expect(first).not.toHaveBeenCalled()
      expect(latest).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(first).not.toHaveBeenCalled()
      expect(latest).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })

  it('centers over its anchor and re-measures on window resize', () => {
    vi.useFakeTimers()
    try {
      const anchor = document.createElement('div')
      document.body.appendChild(anchor)
      anchor.getBoundingClientRect = () => ({ left: 100, width: 400 }) as DOMRect
      const view = render(<Toast text="anchored" anchor={anchor} onDone={vi.fn()} />)
      expect(view.getByRole('alert').style.left).toBe('300px')
      anchor.getBoundingClientRect = () => ({ left: 200, width: 400 }) as DOMRect
      fireEvent(window, new Event('resize'))
      expect(view.getByRole('alert').style.left).toBe('400px')
      anchor.remove()
    } finally {
      vi.useRealTimers()
    }
  })

  it('flows prefixed actions inline as one sentence and hands each press to the owner', () => {
    vi.useFakeTimers()
    try {
      const undo = vi.fn()
      const filter = vi.fn()
      const view = render(
        <Toast
          text="会话已归档，可"
          tone="success"
          actions={[
            { label: '撤销', onClick: undo },
            { prefix: '或', label: '筛选已归档会话', onClick: filter },
          ]}
          onDone={vi.fn()}
        />,
      )
      // The success tone brings the circled green check itself; no icon prop.
      const glyph = view.getByRole('status').querySelector('[aria-hidden]')
      expect(glyph?.className).toContain('success')
      expect(glyph?.querySelector('svg')).toBeTruthy()
      expect(view.getByRole('status').textContent).toBe('会话已归档，可撤销或筛选已归档会话')
      fireEvent.click(view.getByRole('button', { name: '撤销' }))
      expect(undo).toHaveBeenCalledTimes(1)
      fireEvent.click(view.getByRole('button', { name: '筛选已归档会话' }))
      expect(filter).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('renders without an icon and cancels its timer on unmount', () => {
    vi.useFakeTimers()
    try {
      const onDone = vi.fn()
      const view = render(<Toast text="plain" onDone={onDone} />)
      expect(view.getByRole('alert').querySelector('[aria-hidden]')).toBeNull()
      view.unmount()
      vi.advanceTimersByTime(10_000)
      expect(onDone).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})
