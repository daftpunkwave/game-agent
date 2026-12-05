// @vitest-environment jsdom
/** Shared selection triggers expose the complete value, native ref, expansion, and keyboard activation. */
import { createRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { PickerTrigger } from '../src/PickerTrigger.tsx'

afterEach(cleanup)

describe('PickerTrigger', () => {
  it('associates its visible field label with the full value and forwards the native anchor', () => {
    const ref = createRef<HTMLButtonElement>()
    render(<PickerTrigger ref={ref} label="NPC runtime environment" value="Default runtime environment" open={false}
      icon={<svg data-testid="folder" />} />)
    const trigger = screen.getByRole('button', { name: 'NPC runtime environment' })
    expect(ref.current).toBe(trigger)
    expect(trigger.getAttribute('type')).toBe('button')
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    const value = document.getElementById(trigger.getAttribute('aria-describedby')!)!
    expect(value.textContent).toBe('Default runtime environment')
    expect(value.getAttribute('title')).toBe('Default runtime environment')
    expect(screen.getByTestId('folder').closest('[aria-hidden]')?.getAttribute('aria-hidden')).toBe('true')
  })

  it.each(['ArrowDown', 'ArrowUp'])('opens a closed picker with %s without scrolling the page', key => {
    const onClick = vi.fn()
    render(<PickerTrigger label="NPC preset" value="Standard" open={false} onClick={onClick} />)
    const trigger = screen.getByRole('button', { name: 'NPC preset' })
    expect(fireEvent.keyDown(trigger, { key })).toBe(false)
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('keeps pending selection inert and preserves the expansion and value', () => {
    const onClick = vi.fn()
    const view = render(<PickerTrigger label="NPC preset" value="PTC" open={false} busy onClick={onClick} />)
    const trigger = screen.getByRole('button', { name: 'NPC preset' }) as HTMLButtonElement
    expect(trigger.disabled).toBe(true)
    expect(trigger.getAttribute('aria-busy')).toBe('true')
    expect(screen.getByText('PTC').textContent).toBe('PTC')
    fireEvent.click(trigger)
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(onClick).not.toHaveBeenCalled()
    view.rerender(<PickerTrigger label="NPC preset" value="PTC" open={false} onClick={onClick} />)
    expect(trigger.disabled).toBe(false)
    expect(trigger.hasAttribute('aria-busy')).toBe(false)
  })

  it('respects owner keyboard cancellation and does not toggle an already open menu', () => {
    const onClick = vi.fn()
    const view = render(<PickerTrigger label="NPC preset" value="Standard" open={false} onClick={onClick}
      onKeyDown={event => { event.preventDefault() }} />)
    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' })
    expect(onClick).not.toHaveBeenCalled()
    view.rerender(<PickerTrigger label="NPC preset" value="Standard" open onClick={onClick} />)
    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' })
    expect(onClick).not.toHaveBeenCalled()
    expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('true')
  })

  it('does not claim a menu for an action that reloads failed choices', () => {
    const retry = vi.fn()
    render(<PickerTrigger label="NPC preset" value="Reload presets" onClick={retry} />)
    const trigger = screen.getByRole('button')
    expect(trigger.hasAttribute('aria-haspopup')).toBe(false)
    expect(trigger.hasAttribute('aria-expanded')).toBe(false)
    fireEvent.click(trigger)
    expect(retry).toHaveBeenCalledOnce()
  })
})
