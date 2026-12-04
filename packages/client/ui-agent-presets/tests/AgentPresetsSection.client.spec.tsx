/**
 * Responsibilities: Exercise preset selection and unavailable state in Settings.
 * Contracts: The section uses roster results and a document revision for each default change.
 * Constraints: The rendering tests do not create session or Host-side state.
 */
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { ConfigFormSnapshot } from '@game-agent/client-ui-settings/client'
import { AgentPresetsSection, type PresetSettings } from '../src/client/AgentPresetsSection.tsx'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const settings: ConfigFormSnapshot<PresetSettings> = {
  status: 'ready', value: {}, user: {}, base: {}, writable: true, revision: 7,
}
const actions = {
  close: () => {},
  startWithPreset: () => {},
  createNpc: () => Promise.resolve(true),
  loadNpcChoices: () => Promise.resolve({ models: [], permissions: [], tools: [], incomplete: false }),
}

it('renders built-in and custom presets and saves just the chosen default', async () => {
  const list = () => Promise.resolve([
    { id: 'standard', isDefault: true },
    { id: 'ptc', isDefault: false },
    { id: 'local', name: 'Local profile', description: 'Inspect local game state.', isDefault: false },
    { id: 'broken', name: 'Unavailable profile', broken: 'activation failed', isDefault: false },
  ])
  const selectDefault = vi.fn(() => Promise.resolve(true))
  const view = render(<AgentPresetsSection {...actions} list={list} selectDefault={selectDefault} t={key => en[key]}
    usePresetSettings={select => select(settings)} />)
  const standard = (await screen.findByRole('heading', { name: en.presetStandardName })).closest('li')!
  expect(within(standard).getByText(en.currentDefault)).toBeTruthy()
  expect(screen.getByText('Inspect local game state.')).toBeTruthy()
  const broken = screen.getByRole('heading', { name: 'Unavailable profile' }).closest('li')!
  expect(within(broken).getByText(en.unavailable)).toBeTruthy()
  expect(within(broken).queryByRole('button')).toBeNull()

  const ptc = screen.getByRole('heading', { name: en.presetPtcName }).closest('li')!
  fireEvent.click(within(ptc).getByRole('button', { name: 'PTC · Set as default' }))
  await waitFor(() => { expect(selectDefault).toHaveBeenCalledExactlyOnceWith('ptc', 7) })
  view.rerender(<AgentPresetsSection {...actions} list={list} selectDefault={selectDefault} t={key => en[key]}
    usePresetSettings={select => select({ ...settings, value: { selectedDefault: 'ptc' }, revision: 8 })} />)
  expect(within(ptc).getByText(en.currentDefault)).toBeTruthy()
  expect(within(standard).queryByText(en.currentDefault)).toBeNull()
})

it('keeps the current default when the settings write is refused', async () => {
  const list = () => Promise.resolve([{ id: 'standard', isDefault: true }, { id: 'ptc', isDefault: false }])
  render(<AgentPresetsSection {...actions} list={list} selectDefault={() => Promise.resolve(false)} t={key => en[key]}
    usePresetSettings={select => select(settings)} />)
  fireEvent.click(await screen.findByRole('button', { name: 'PTC · Set as default' }))
  expect((await screen.findByRole('alert')).textContent).toBe(en.saveFailed)
  const standard = screen.getByRole('heading', { name: en.presetStandardName }).closest('li')!
  expect(within(standard).getByText(en.currentDefault)).toBeTruthy()
})

it('creates an NPC type from the visible model, permission, and tool controls', async () => {
  const createNpc = vi.fn(() => Promise.resolve(true))
  render(<AgentPresetsSection {...actions} list={() => Promise.resolve([{ id: 'standard', isDefault: true }])}
    selectDefault={() => Promise.resolve(true)} createNpc={createNpc} t={key => en[key]}
    loadNpcChoices={() => Promise.resolve({
      models: [{ provider: 'relay', model: 'demo-model', label: 'Relay / Demo Model' }],
      permissions: [{ value: 'read-only', name: 'Read only' }],
      tools: ['inspect'], incomplete: false,
    })}
    usePresetSettings={select => select(settings)} />)
  await screen.findByRole('heading', { name: en.presetStandardName })
  fireEvent.click(screen.getByRole('button', { name: en.createPreset }))
  fireEvent.change(screen.getByLabelText(en.presetId), { target: { value: 'alliance-helper' } })
  fireEvent.change(screen.getByLabelText(en.presetName), { target: { value: 'Alliance helper' } })
  fireEvent.change(screen.getByLabelText(en.npcKind), { target: { value: 'type' } })
  fireEvent.change(screen.getByLabelText(en.objective), { target: { value: 'Answer allied requests.' } })
  fireEvent.change(screen.getByLabelText(en.persona), { target: { value: 'Use a calm voice.' } })
  await screen.findByRole('option', { name: 'Relay / Demo Model' })
  fireEvent.change(screen.getByLabelText(en.model), { target: { value: '0' } })
  fireEvent.change(screen.getByLabelText(en.permissions), { target: { value: 'read-only' } })
  fireEvent.click(screen.getByLabelText(en.limitTools))
  fireEvent.click(screen.getByRole('checkbox', { name: 'inspect' }))
  fireEvent.click(screen.getByRole('button', { name: en.savePreset }))
  await waitFor(() => expect(createNpc).toHaveBeenCalledExactlyOnceWith('npc-alliance-helper', {
    kind: 'type', executor: 'native', name: 'Alliance helper', objective: 'Answer allied requests.',
    persona: 'Use a calm voice.', model: { provider: 'relay', model: 'demo-model' },
    permissionPreset: 'read-only', tools: ['inspect'],
  }, 7))
})
