/**
 * Responsibilities: Verify the draft preset menu through its visible selection control and owner callback.
 * Contracts: Loading, unavailable options, pending selection, and rejected writes never invent a recorded preset.
 * Constraints: Tests mount the real roster hook and shared menu without Host state or model calls.
 */
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentPresetRow } from '@game-agent/agent-preset-registry/types'
import type { ConfigFormSnapshot } from '@game-agent/client-ui-settings/client'
import { AgentPresetPicker } from '../src/client/AgentPresetPicker.tsx'
import type { PresetSettings } from '../src/client/AgentPresetsSection.tsx'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const settings: ConfigFormSnapshot<PresetSettings> = {
  status: 'ready', value: {}, user: {}, base: {}, writable: true, revision: 7,
}
const presets: readonly AgentPresetRow[] = [
  { id: 'standard', isDefault: true },
  { id: 'ptc', isDefault: false },
  { id: 'unavailable', name: 'Unavailable profile', broken: 'activation failed', isDefault: false },
]
const usePresetSettings = <S,>(select: (snapshot: ConfigFormSnapshot<PresetSettings>) => S): S => select(settings)
const t = (key: keyof typeof en): string => en[key]

describe('NPC draft preset picker', () => {
  it('loads the roster and exposes choices through the same anchored menu used by environments', async () => {
    const roster = Promise.withResolvers<readonly AgentPresetRow[]>()
    const list = vi.fn(() => roster.promise)
    const onSelect = vi.fn(async () => {})
    render(<AgentPresetPicker list={list} t={t} usePresetSettings={usePresetSettings} presetId="standard" onSelect={onSelect} />)
    const trigger = screen.getByRole('button', { name: en.pickerLabel }) as HTMLButtonElement
    expect(trigger.disabled).toBe(true)
    expect(trigger.getAttribute('aria-busy')).toBe('true')
    await act(async () => { roster.resolve(presets); await roster.promise })
    expect(trigger.disabled).toBe(false)
    expect(screen.getByText(en.presetStandardName).textContent).toBe(en.presetStandardName)
    fireEvent.click(trigger)
    const menu = screen.getByRole('menu')
    expect(menu.hasAttribute('data-match-anchor-width')).toBe(true)
    expect(within(menu).getAllByRole('menuitem').map(item => item.textContent?.trim()))
      .toEqual([en.presetStandardName, en.presetPtcName, 'Unavailable profile · ' + en.unavailable])
    const unavailable = within(menu).getByRole('menuitem', { name: 'Unavailable profile · ' + en.unavailable }) as HTMLButtonElement
    expect(unavailable.disabled).toBe(true)
    fireEvent.click(unavailable)
    expect(onSelect).not.toHaveBeenCalled()
    fireEvent.click(within(menu).getByRole('menuitem', { name: en.presetPtcName }))
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('ptc')
    await waitFor(() => { expect(trigger.getAttribute('aria-expanded')).toBe('false') })
  })

  it('retains the recorded choice after rejection and reports the error inline', async () => {
    const list = () => Promise.resolve(presets)
    const onSelect = vi.fn(async () => { throw new Error('selection refused') })
    render(<AgentPresetPicker list={list} t={t} usePresetSettings={usePresetSettings} presetId="standard" onSelect={onSelect} />)
    await screen.findByText(en.presetStandardName)
    fireEvent.click(screen.getByRole('button', { name: en.pickerLabel }))
    fireEvent.click(screen.getByRole('menuitem', { name: en.presetPtcName }))
    expect((await screen.findByRole('alert')).textContent).toBe(en.pickerFailed)
    expect(screen.getByText(en.presetStandardName).textContent).toBe(en.presetStandardName)
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('ptc')
  })

  it('locks the trigger while the owner applies a new preset', async () => {
    const list = () => Promise.resolve(presets)
    const view = render(<AgentPresetPicker list={list} t={t} usePresetSettings={usePresetSettings}
      presetId="standard" pendingPreset="ptc" onSelect={async () => {}} />)
    const trigger = screen.getByRole('button', { name: en.pickerLabel }) as HTMLButtonElement
    await screen.findByText(en.presetPtcName)
    expect(trigger.disabled).toBe(true)
    expect(trigger.getAttribute('aria-busy')).toBe('true')
    view.rerender(<AgentPresetPicker list={list} t={t} usePresetSettings={usePresetSettings}
      presetId="ptc" onSelect={async () => {}} />)
    expect(trigger.disabled).toBe(false)
    expect(trigger.hasAttribute('aria-busy')).toBe(false)
  })

  it('retries failed roster loading without replacing the field with different button chrome', async () => {
    const list = vi.fn<() => Promise<readonly AgentPresetRow[]>>()
      .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(presets)
    render(<AgentPresetPicker list={list} t={t} usePresetSettings={usePresetSettings} presetId="standard" onSelect={async () => {}} />)
    await screen.findByText(en.pickerReload)
    const trigger = screen.getByRole('button', { name: en.pickerLabel }) as HTMLButtonElement
    expect(trigger.disabled).toBe(false)
    expect(trigger.hasAttribute('aria-haspopup')).toBe(false)
    fireEvent.click(trigger)
    await screen.findByText(en.presetStandardName)
    expect(list).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: en.pickerLabel })).toBe(trigger)
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu')
  })

  it('keeps a missing recorded preset visible and refuses an empty roster', async () => {
    render(<AgentPresetPicker list={() => Promise.resolve([])} t={t} usePresetSettings={usePresetSettings}
      presetId="removed-profile" onSelect={async () => {}} />)
    await screen.findByText('removed-profile')
    const trigger = screen.getByRole('button', { name: en.pickerLabel }) as HTMLButtonElement
    expect(trigger.disabled).toBe(true)
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
