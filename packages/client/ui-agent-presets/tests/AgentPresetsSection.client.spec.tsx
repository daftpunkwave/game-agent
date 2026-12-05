/**
 * Responsibilities: Exercise preset selection and unavailable state in Settings.
 * Contracts: The section uses roster results and a document revision for each default change.
 * Constraints: The rendering tests do not create session or Host-side state.
 */
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Context } from '@game-agent/kernel'
import type { NpcPresetProfile } from '@game-agent/agent-preset-registry/types'
import type { ConfigForm, ConfigFormSnapshot } from '@game-agent/client-ui-settings/client'
import { AgentPresetsSection, type AgentPresetsInjected, type PresetSettings } from '../src/client/AgentPresetsSection.tsx'
import { apply } from '../src/client/index.ts'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const settings: ConfigFormSnapshot<PresetSettings> = {
  status: 'ready', value: {}, user: {}, base: {}, writable: true, revision: 7,
}
const actions = {
  close: () => {},
  startWithPreset: () => {},
  saveNpc: () => Promise.resolve(true),
  deleteNpc: () => Promise.resolve(true),
  loadNpcChoices: () => Promise.resolve({ models: [], permissions: [], tools: [], incomplete: false }),
  loadTools: () => Promise.resolve([]),
}

it('preserves the complete focus ring at the scrolling form edges without shifting the text column', () => {
  const css = readFileSync(resolve(import.meta.dirname, '../src/client/AgentPresetsSection.module.css'), 'utf8')
  const scroll = css.match(/\.fieldScroll\s*\{([^}]+)\}/)?.[1] ?? ''
  expect(scroll).toContain('padding: var(--ui-space-1) var(--ui-space-1) var(--ui-space-2)')
  expect(scroll).toContain('margin-inline: calc(-1 * var(--ui-space-1))')
  expect(scroll).toContain('overflow-y: auto')
  expect(css).toContain('outline: 2px solid var(--ui-focus-ring-color, var(--ui-alias-state-business-primary))')
  expect(css).toContain('outline-offset: 2px')
})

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

it('renders named grouped list rows with actions and tool disclosures scoped to each preset', async () => {
  const loadTools = vi.fn(() => Promise.resolve(['inspect']))
  render(<AgentPresetsSection {...actions} loadTools={loadTools}
    list={() => Promise.resolve([
      { id: 'standard', isDefault: true }, { id: 'ptc', isDefault: false },
      { id: 'npc-helper', name: 'Alliance helper', description: 'Inspect requests and provide a detailed response.',
        isDefault: false, npc: { kind: 'type', name: 'Alliance helper', objective: 'Answer allied requests.', executor: 'native' } },
    ])}
    selectDefault={() => Promise.resolve(true)} t={key => en[key]} usePresetSettings={select => select(settings)} />)
  const builtIn = await screen.findByRole('list', { name: en.builtIn })
  const custom = screen.getByRole('list', { name: en.custom })
  expect(within(builtIn).getAllByRole('listitem').map(row => row.getAttribute('aria-labelledby')))
    .toEqual([en.presetStandardName, en.presetPtcName].map(name => within(builtIn).getByRole('heading', { name }).id))
  const helper = within(custom).getByRole('listitem', { name: 'Alliance helper' })
  expect(within(helper).getByText('Answer allied requests.')).toBeTruthy()
  expect(within(helper).getByRole('button', { name: 'Alliance helper · ' + en.startWithPreset })).toBeTruthy()
  expect(within(helper).getByRole('button', { name: 'Alliance helper · ' + en.setDefault })).toBeTruthy()
  expect(loadTools).not.toHaveBeenCalled()
  fireEvent.click(within(helper).getByRole('button', { name: 'Alliance helper · ' + en.viewTools }))
  expect(await within(helper).findByRole('list', { name: 'Alliance helper · ' + en.viewTools })).toHaveProperty('textContent', 'inspect')
  expect(loadTools).toHaveBeenCalledExactlyOnceWith('npc-helper')
  expect(within(builtIn).queryByRole('searchbox')).toBeNull()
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
  const saveNpc = vi.fn(() => Promise.resolve(true))
  render(<AgentPresetsSection {...actions} list={() => Promise.resolve([{ id: 'standard', isDefault: true }])}
    selectDefault={() => Promise.resolve(true)} saveNpc={saveNpc} t={key => en[key]}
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
  fireEvent.click(screen.getByText(en.runtimeOptions))
  await screen.findByRole('option', { name: 'Relay / Demo Model' })
  fireEvent.change(screen.getByLabelText(en.model), { target: { value: JSON.stringify(['relay', 'demo-model']) } })
  fireEvent.change(screen.getByLabelText(en.permissions), { target: { value: 'read-only' } })
  fireEvent.click(screen.getByLabelText(en.limitTools))
  fireEvent.click(screen.getByRole('checkbox', { name: 'inspect' }))
  fireEvent.click(screen.getByRole('button', { name: en.savePreset }))
  await waitFor(() => expect(saveNpc).toHaveBeenCalledExactlyOnceWith('npc-alliance-helper', {
    kind: 'type', executor: 'native', name: 'Alliance helper', objective: 'Answer allied requests.',
    persona: 'Use a calm voice.', model: { provider: 'relay', model: 'demo-model' },
    permissionPreset: 'read-only', tools: ['inspect'],
  }, 7))
  expect(await screen.findByRole('status')).toHaveProperty('textContent', en.createdPreset.replace('{name}', 'Alliance helper'))
})

it.each(['-scout', '1scout', 'SCOUT', 'scout--copy', 'scout-', 'scout_copy', 'scout!', 'a'.repeat(65)])(
  'rejects the invalid NPC ID suffix %s before invoking a write', async invalid => {
    const saveNpc = vi.fn(() => Promise.resolve(true))
    render(<AgentPresetsSection {...actions} list={() => Promise.resolve([{ id: 'standard', isDefault: true }])}
      selectDefault={() => Promise.resolve(true)} saveNpc={saveNpc} t={key => en[key]}
      usePresetSettings={select => select(settings)} />)
    await screen.findByRole('heading', { name: en.presetStandardName })
    fireEvent.click(screen.getByRole('button', { name: en.createPreset }))
    fireEvent.change(screen.getByLabelText(en.presetName), { target: { value: 'Scout' } })
    fireEvent.change(screen.getByLabelText(en.objective), { target: { value: 'Inspect game state.' } })
    fireEvent.change(screen.getByLabelText(en.presetId), { target: { value: invalid } })
    expect(screen.getByRole<HTMLButtonElement>('button', { name: en.savePreset }).disabled).toBe(true)
    fireEvent.submit(screen.getByRole('form', { name: en.createPreset }))
    expect(saveNpc).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(en.presetId), { target: { value: 'scout-0' } })
    expect(screen.getByRole<HTMLButtonElement>('button', { name: en.savePreset }).disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: en.savePreset }))
    await waitFor(() => expect(saveNpc).toHaveBeenCalledExactlyOnceWith('npc-scout-0', {
      kind: 'individual', executor: 'native', name: 'Scout', objective: 'Inspect game state.',
    }, 7))
  },
)

it('keeps creation at the bottom and returns focus after cancelling the dedicated view', async () => {
  const saveNpc = vi.fn(() => Promise.resolve(true))
  const list = () => Promise.resolve([{ id: 'standard', isDefault: true }])
  render(<AgentPresetsSection {...actions} list={list} saveNpc={saveNpc}
    selectDefault={() => Promise.resolve(true)} t={key => en[key]} usePresetSettings={select => select(settings)} />)
  const preset = await screen.findByRole('heading', { name: en.presetStandardName })
  const trigger = screen.getByRole('button', { name: en.createPreset })
  const footer = trigger.closest('footer')!
  expect(preset.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
  fireEvent.click(trigger)
  expect(screen.queryByRole('heading', { name: en.presetStandardName })).toBeNull()
  expect(document.activeElement).toBe(screen.getByLabelText(en.presetName))
  fireEvent.click(screen.getByRole('button', { name: en.cancel }))
  await screen.findByRole('heading', { name: en.presetStandardName })
  expect(document.activeElement).toBe(screen.getByRole('button', { name: en.createPreset }))
  expect(saveNpc).not.toHaveBeenCalled()
})

it('restores creation focus after the saved preset revision finishes refreshing the roster', async () => {
  const refresh = Promise.withResolvers<readonly { id: string; isDefault: boolean }[]>()
  const list = vi.fn().mockResolvedValueOnce([{ id: 'standard', isDefault: true }]).mockImplementationOnce(() => refresh.promise)
  function Bench() {
    const [config, setConfig] = useState(settings)
    return <AgentPresetsSection {...actions} list={list} selectDefault={() => Promise.resolve(true)} t={key => en[key]}
      saveNpc={async () => { setConfig({ ...settings, revision: 8 }); return true }}
      usePresetSettings={select => select(config)} />
  }
  render(<Bench />)
  await screen.findByRole('heading', { name: en.presetStandardName })
  fireEvent.click(screen.getByRole('button', { name: en.createPreset }))
  fireEvent.change(screen.getByLabelText(en.presetName), { target: { value: 'Inspector' } })
  fireEvent.change(screen.getByLabelText(en.presetId), { target: { value: 'inspector' } })
  fireEvent.change(screen.getByLabelText(en.objective), { target: { value: 'Inspect game state.' } })
  fireEvent.click(screen.getByRole('button', { name: en.savePreset }))
  await screen.findByText(en.createdPreset.replace('{name}', 'Inspector'))
  expect(screen.getByRole<HTMLButtonElement>('button', { name: en.createPreset }).disabled).toBe(true)
  await act(async () => { refresh.resolve([{ id: 'standard', isDefault: true }, { id: 'npc-inspector', isDefault: false }]); await refresh.promise })
  const trigger = screen.getByRole<HTMLButtonElement>('button', { name: en.createPreset })
  expect(trigger.disabled).toBe(false)
  expect(document.activeElement).toBe(trigger)
})

it('loads tools only when disclosed and filters the authoritative scoped result', async () => {
  const loadTools = vi.fn(() => Promise.resolve(['inspect_state', 'send_message']))
  render(<AgentPresetsSection {...actions} loadTools={loadTools}
    list={() => Promise.resolve([{ id: 'standard', isDefault: true }, { id: 'ptc', isDefault: false }])}
    selectDefault={() => Promise.resolve(true)} t={key => en[key]} usePresetSettings={select => select(settings)} />)
  const trigger = await screen.findByRole('button', { name: en.presetStandardName + ' · ' + en.viewTools })
  expect(loadTools).not.toHaveBeenCalled()
  fireEvent.click(trigger)
  await screen.findByText('inspect_state')
  expect(loadTools).toHaveBeenCalledExactlyOnceWith('standard')
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  const search = screen.getByRole('searchbox', { name: en.filterTools })
  expect(document.getElementById(trigger.getAttribute('aria-controls') ?? '')?.contains(search)).toBe(true)
  fireEvent.change(search, { target: { value: ' INSPECT ' } })
  expect(screen.getByText('inspect_state')).toBeTruthy()
  expect(screen.queryByText('send_message')).toBeNull()
  fireEvent.change(search, { target: { value: 'missing' } })
  expect(screen.getByText(en.noToolMatches)).toBeTruthy()
  fireEvent.click(trigger)
  expect(screen.queryByRole('searchbox', { name: en.filterTools })).toBeNull()
  expect(trigger.hasAttribute('aria-controls')).toBe(false)
  fireEvent.click(trigger)
  await screen.findByText('send_message')
  expect(loadTools).toHaveBeenCalledTimes(2)
})

it('retries a failed tool read and distinguishes a genuine empty tool roster', async () => {
  const loadTools = vi.fn<(_: string) => Promise<readonly string[]>>()
    .mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce([])
  render(<AgentPresetsSection {...actions} loadTools={loadTools}
    list={() => Promise.resolve([{ id: 'standard', isDefault: true }])}
    selectDefault={() => Promise.resolve(true)} t={key => en[key]} usePresetSettings={select => select(settings)} />)
  fireEvent.click(await screen.findByRole('button', { name: en.presetStandardName + ' · ' + en.viewTools }))
  expect((await screen.findByRole('alert')).textContent).toBe(en.toolsFailed)
  expect(screen.queryByText(en.noTools)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: en.retry }))
  expect((await screen.findByText(en.noTools)).getAttribute('role')).toBe('status')
  expect(loadTools).toHaveBeenCalledTimes(2)
})

it('ignores an obsolete tool response after collapse and reopening', async () => {
  const obsolete = Promise.withResolvers<readonly string[]>()
  const loadTools = vi.fn<(_: string) => Promise<readonly string[]>>()
    .mockImplementationOnce(() => obsolete.promise).mockResolvedValueOnce(['current_tool'])
  render(<AgentPresetsSection {...actions} loadTools={loadTools}
    list={() => Promise.resolve([{ id: 'standard', isDefault: true }])}
    selectDefault={() => Promise.resolve(true)} t={key => en[key]} usePresetSettings={select => select(settings)} />)
  const trigger = await screen.findByRole('button', { name: en.presetStandardName + ' · ' + en.viewTools })
  fireEvent.click(trigger)
  fireEvent.click(trigger)
  fireEvent.click(trigger)
  await screen.findByText('current_tool')
  await act(async () => { obsolete.resolve(['obsolete_tool']); await obsolete.promise })
  expect(loadTools).toHaveBeenCalledTimes(2)
  expect(screen.getByText('current_tool')).toBeTruthy()
  expect(screen.queryByText('obsolete_tool')).toBeNull()
})

it('keeps the authoring draft on a refused save and rejects duplicate IDs before writing', async () => {
  const saveNpc = vi.fn(() => Promise.resolve(false))
  render(<AgentPresetsSection {...actions} saveNpc={saveNpc}
    list={() => Promise.resolve([{ id: 'npc-helper', name: 'Existing helper', isDefault: true }])}
    selectDefault={() => Promise.resolve(true)} t={key => en[key]} usePresetSettings={select => select(settings)} />)
  await screen.findByRole('heading', { name: 'Existing helper' })
  fireEvent.click(screen.getByRole('button', { name: en.createPreset }))
  fireEvent.change(screen.getByLabelText(en.presetName), { target: { value: 'New helper' } })
  fireEvent.change(screen.getByLabelText(en.presetId), { target: { value: 'helper' } })
  fireEvent.change(screen.getByLabelText(en.objective), { target: { value: 'Inspect game state.' } })
  expect(screen.getByText(en.duplicatePreset)).toBeTruthy()
  expect(screen.getByRole<HTMLButtonElement>('button', { name: en.savePreset }).disabled).toBe(true)
  expect(saveNpc).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText(en.presetId), { target: { value: 'new-helper' } })
  fireEvent.click(screen.getByRole('button', { name: en.savePreset }))
  expect((await screen.findByRole('alert')).textContent).toBe(en.createFailed)
  expect(screen.getByLabelText<HTMLInputElement>(en.presetName).value).toBe('New helper')
  expect(screen.getByLabelText<HTMLTextAreaElement>(en.objective).value).toBe('Inspect game state.')
  expect(saveNpc).toHaveBeenCalledExactlyOnceWith('npc-new-helper', {
    kind: 'individual', executor: 'native', name: 'New helper', objective: 'Inspect game state.',
  }, 7)
})

it('allows tool inspection in read-only settings without exposing creation or default writes', async () => {
  const selectDefault = vi.fn(() => Promise.resolve(true))
  render(<AgentPresetsSection {...actions} loadTools={() => Promise.resolve(['inspect'])}
    list={() => Promise.resolve([{ id: 'standard', isDefault: true }, { id: 'ptc', isDefault: false }])}
    selectDefault={selectDefault} t={key => en[key]} usePresetSettings={select => select({ ...settings, writable: false })} />)
  fireEvent.click(await screen.findByRole('button', { name: en.presetStandardName + ' · ' + en.viewTools }))
  await screen.findByText('inspect')
  expect(screen.queryByRole('button', { name: en.createPreset })).toBeNull()
  expect(screen.queryByRole('button', { name: 'PTC · Set as default' })).toBeNull()
  expect(selectDefault).not.toHaveBeenCalled()
})

const profile: NpcPresetProfile = {
  kind: 'type', name: 'Alliance helper', objective: 'Answer allied requests.', executor: 'ptc',
  description: 'Assist the alliance.', game: 'Alliance game', language: 'English', persona: 'Use a calm voice.',
  model: { provider: 'saved-relay', model: 'saved-model' }, permissionPreset: 'saved-permission', tools: ['inspect', 'saved_tool'],
}
const managedSettings: ConfigFormSnapshot<PresetSettings> = {
  ...settings, value: { selectedDefault: 'npc-helper', npcPresets: { 'npc-helper': profile } },
}
const managedRows = [
  { id: 'standard', isDefault: false }, { id: 'ptc', isDefault: false },
  { id: 'npc-helper', name: profile.name, isDefault: true, npc: profile },
]
const managedList = () => Promise.resolve(managedRows)

function chooseManagement(action: 'editPreset' | 'copyPreset' | 'deletePreset', name = profile.name): void {
  fireEvent.click(screen.getByRole('button', { name: name + ' · ' + en.managePreset }))
  fireEvent.click(screen.getByRole('menuitem', { name: en[action] }))
}

it('edits a managed preset under its existing ID and preserves choices missing from the host catalogs', async () => {
  const saveNpc = vi.fn(() => Promise.resolve(true))
  const selectDefault = vi.fn(() => Promise.resolve(true))
  const startWithPreset = vi.fn()
  render(<AgentPresetsSection {...actions} list={managedList} saveNpc={saveNpc} selectDefault={selectDefault}
    startWithPreset={startWithPreset} t={key => en[key]} usePresetSettings={select => select(managedSettings)}
    loadNpcChoices={() => Promise.resolve({
      models: [{ provider: 'other', model: 'other-model', label: 'Other model' }],
      permissions: [{ value: 'read-only', name: 'Read only' }], tools: ['inspect'], incomplete: false,
    })} />)
  await screen.findByRole('heading', { name: profile.name })
  const management = screen.getByRole('button', { name: profile.name + ' · ' + en.managePreset })
  expect(management.textContent).toBe(en.managePreset)
  expect(management.querySelector('svg')).toBeNull()
  expect(within(screen.getByRole('list', { name: en.builtIn })).queryByRole('button', { name: /Manage/ })).toBeNull()
  chooseManagement('editPreset')
  expect(screen.getByRole('form', { name: en.editPreset })).toBeTruthy()
  expect(screen.getByLabelText<HTMLInputElement>(en.presetId).readOnly).toBe(true)
  expect(screen.getByLabelText<HTMLInputElement>(en.presetId).value).toBe('helper')
  expect(screen.getByLabelText<HTMLInputElement>(en.presetName).value).toBe(profile.name)
  expect(screen.getByLabelText<HTMLInputElement>(en.game).value).toBe(profile.game)
  expect(screen.getByLabelText<HTMLInputElement>(en.description).value).toBe(profile.description)
  expect(screen.getByLabelText<HTMLTextAreaElement>(en.persona).value).toBe(profile.persona)
  fireEvent.click(screen.getByText(en.runtimeOptions))
  await screen.findByRole('option', { name: 'Other model' })
  expect(screen.getByLabelText<HTMLSelectElement>(en.model).value).toBe(JSON.stringify(['saved-relay', 'saved-model']))
  expect(screen.getByLabelText<HTMLSelectElement>(en.permissions).value).toBe('saved-permission')
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: en.limitTools }).checked).toBe(true)
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'saved_tool ' + en.savedOption }).checked).toBe(true)
  fireEvent.change(screen.getByLabelText(en.objective), { target: { value: 'Inspect requests before answering.' } })
  fireEvent.click(screen.getByRole('button', { name: en.saveChanges }))
  await waitFor(() => expect(saveNpc).toHaveBeenCalledExactlyOnceWith('npc-helper', {
    ...profile, objective: 'Inspect requests before answering.',
  }, 7))
  await screen.findByText(en.updatedPreset.replace('{name}', profile.name))
  expect(document.activeElement).toBe(screen.getByRole('button', { name: profile.name + ' · ' + en.managePreset }))
  expect(selectDefault).not.toHaveBeenCalled()
  expect(startWithPreset).not.toHaveBeenCalled()
})

it('copies a preset into a distinct suggested ID and retains the source and its runtime configuration', async () => {
  const saveNpc = vi.fn(() => Promise.resolve(true))
  const selectDefault = vi.fn(() => Promise.resolve(true))
  const list = () => Promise.resolve([...managedRows,
    { id: 'npc-helper-copy', isDefault: false }, { id: 'npc-helper-copy-2', isDefault: false },
  ])
  render(<AgentPresetsSection {...actions} list={list} saveNpc={saveNpc} selectDefault={selectDefault} t={key => en[key]}
    usePresetSettings={select => select(managedSettings)} />)
  await screen.findByRole('heading', { name: profile.name })
  chooseManagement('copyPreset')
  expect(screen.getByRole('form', { name: en.copyPreset })).toBeTruthy()
  const id = screen.getByLabelText<HTMLInputElement>(en.presetId)
  expect(id.readOnly).toBe(false)
  expect(id.value).toBe('helper-copy-3')
  const copiedName = en.copyName.replace('{name}', profile.name)
  expect(screen.getByLabelText<HTMLInputElement>(en.presetName).value).toBe(copiedName)
  fireEvent.change(id, { target: { value: 'helper' } })
  expect(screen.getByRole<HTMLButtonElement>('button', { name: en.savePreset }).disabled).toBe(true)
  expect(screen.getByRole('alert').textContent).toBe(en.duplicatePreset)
  fireEvent.change(id, { target: { value: 'helper-copy-3' } })
  fireEvent.click(screen.getByRole('button', { name: en.savePreset }))
  await waitFor(() => expect(saveNpc).toHaveBeenCalledExactlyOnceWith('npc-helper-copy-3', { ...profile, name: copiedName }, 7))
  await screen.findByText(en.copiedPreset.replace('{name}', copiedName))
  expect(managedSettings.value?.npcPresets?.['npc-helper']).toEqual(profile)
  expect(selectDefault).not.toHaveBeenCalled()
})

it('keeps copied IDs bounded and removes a separator at the truncation boundary without backtracking', async () => {
  const sourceId = 'npc-' + 'a'.repeat(58) + '-tail'
  const occupiedId = 'npc-' + 'a'.repeat(58) + '-copy'
  const expected = 'a'.repeat(57) + '-copy-2'
  const saveNpc = vi.fn(() => Promise.resolve(true))
  render(<AgentPresetsSection {...actions} list={() => Promise.resolve([
    { id: sourceId, name: profile.name, isDefault: true, npc: profile }, { id: occupiedId, isDefault: false },
  ])} selectDefault={() => Promise.resolve(true)} saveNpc={saveNpc} t={key => en[key]}
    usePresetSettings={select => select({ ...managedSettings, value: { npcPresets: { [sourceId]: profile } } })} />)
  await screen.findByRole('heading', { name: profile.name })
  chooseManagement('copyPreset')
  expect(screen.getByLabelText<HTMLInputElement>(en.presetId).value).toBe(expected)
  expect(expected).toHaveLength(64)
  fireEvent.click(screen.getByRole('button', { name: en.savePreset }))
  await waitFor(() => expect(saveNpc).toHaveBeenCalledExactlyOnceWith('npc-' + expected, {
    ...profile, name: en.copyName.replace('{name}', profile.name),
  }, 7))
})

it.each([{ tools: undefined }, { tools: [] as readonly string[] }])('preserves the copied tool policy %j instead of conflating inheritance and an empty allow-list', async ({ tools }) => {
  const source: NpcPresetProfile = { kind: 'individual', name: 'Scout', objective: 'Inspect game state.', executor: 'native',
    ...tools === undefined ? {} : { tools } }
  const saveNpc = vi.fn(() => Promise.resolve(true))
  render(<AgentPresetsSection {...actions} saveNpc={saveNpc} selectDefault={() => Promise.resolve(true)} t={key => en[key]}
    list={() => Promise.resolve([{ id: 'npc-scout', name: source.name, isDefault: true, npc: source }])}
    usePresetSettings={select => select({ ...settings, value: { npcPresets: { 'npc-scout': source } } })} />)
  await screen.findByRole('heading', { name: source.name })
  chooseManagement('copyPreset', source.name)
  fireEvent.click(screen.getByRole('button', { name: en.savePreset }))
  await waitFor(() => expect(saveNpc).toHaveBeenCalledExactlyOnceWith('npc-scout-copy', {
    ...source, name: en.copyName.replace('{name}', source.name),
  }, 7))
})

it('does not overwrite a concurrent preset revision or reset the draft while editing', async () => {
  const saveNpc = vi.fn(() => Promise.resolve(true))
  const props = { ...actions, saveNpc, list: managedList, selectDefault: () => Promise.resolve(true), t: (key: keyof typeof en) => en[key] }
  const view = render(<AgentPresetsSection {...props} usePresetSettings={select => select(managedSettings)} />)
  await screen.findByRole('heading', { name: profile.name })
  chooseManagement('editPreset')
  fireEvent.change(screen.getByLabelText(en.objective), { target: { value: 'Keep my unsaved objective.' } })
  const newer = { ...managedSettings, revision: 8, value: {
    npcPresets: { 'npc-helper': { ...profile, objective: 'Another editor saved this.' } },
  } }
  view.rerender(<AgentPresetsSection {...props} usePresetSettings={select => select(newer)} />)
  expect(screen.getByRole('alert').textContent).toBe(en.settingsChanged)
  expect(screen.getByRole<HTMLButtonElement>('button', { name: en.saveChanges }).disabled).toBe(true)
  expect(screen.getByLabelText<HTMLTextAreaElement>(en.objective).value).toBe('Keep my unsaved objective.')
  fireEvent.click(screen.getByRole('button', { name: en.saveChanges }))
  expect(saveNpc).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: en.cancel }))
  await screen.findByRole('heading', { name: profile.name })
  chooseManagement('editPreset')
  expect(screen.getByLabelText<HTMLTextAreaElement>(en.objective).value).toBe('Another editor saved this.')
})

it('removes optional runtime overrides only when the operator explicitly chooses Host defaults', async () => {
  const saveNpc = vi.fn(() => Promise.resolve(true))
  render(<AgentPresetsSection {...actions} list={managedList} saveNpc={saveNpc} selectDefault={() => Promise.resolve(true)}
    t={key => en[key]} usePresetSettings={select => select(managedSettings)} />)
  await screen.findByRole('heading', { name: profile.name })
  chooseManagement('editPreset')
  fireEvent.click(screen.getByText(en.runtimeOptions))
  fireEvent.change(screen.getByLabelText(en.model), { target: { value: '' } })
  fireEvent.change(screen.getByLabelText(en.permissions), { target: { value: '' } })
  fireEvent.click(screen.getByRole('checkbox', { name: en.limitTools }))
  fireEvent.click(screen.getByRole('button', { name: en.saveChanges }))
  const { model: _model, permissionPreset: _permission, tools: _tools, ...expected } = profile
  await waitFor(() => expect(saveNpc).toHaveBeenCalledExactlyOnceWith('npc-helper', expected, 7))
})

it('blocks saving when the settings become read-only without discarding edited text', async () => {
  const saveNpc = vi.fn(() => Promise.resolve(true))
  const props = { ...actions, list: managedList, saveNpc, selectDefault: () => Promise.resolve(true), t: (key: keyof typeof en) => en[key] }
  const view = render(<AgentPresetsSection {...props} usePresetSettings={select => select(managedSettings)} />)
  await screen.findByRole('heading', { name: profile.name })
  chooseManagement('editPreset')
  fireEvent.change(screen.getByLabelText(en.objective), { target: { value: 'My unsaved objective.' } })
  view.rerender(<AgentPresetsSection {...props} usePresetSettings={select => select({ ...managedSettings, writable: false })} />)
  expect(screen.getByRole('alert').textContent).toBe(en.readOnly)
  expect(screen.getByRole<HTMLButtonElement>('button', { name: en.saveChanges }).disabled).toBe(true)
  expect(screen.getByLabelText<HTMLTextAreaElement>(en.objective).value).toBe('My unsaved objective.')
  expect(saveNpc).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: en.cancel }))
  await screen.findByRole('heading', { name: profile.name })
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: en.title }))
})

it('retains the edited fields on rejection and blocks duplicate submissions while saving', async () => {
  const answer = Promise.withResolvers<boolean>()
  const saveNpc = vi.fn(() => answer.promise)
  render(<AgentPresetsSection {...actions} list={managedList} saveNpc={saveNpc} selectDefault={() => Promise.resolve(true)}
    t={key => en[key]} usePresetSettings={select => select(managedSettings)} />)
  await screen.findByRole('heading', { name: profile.name })
  chooseManagement('editPreset')
  fireEvent.change(screen.getByLabelText(en.presetName), { target: { value: 'Updated helper' } })
  fireEvent.click(screen.getByRole('button', { name: en.saveChanges }))
  expect(screen.getByRole<HTMLButtonElement>('button', { name: en.saving }).disabled).toBe(true)
  expect(screen.getByRole<HTMLButtonElement>('button', { name: en.cancel }).disabled).toBe(true)
  expect(screen.getByLabelText<HTMLInputElement>(en.presetName).matches(':disabled')).toBe(true)
  await act(async () => { answer.resolve(false); await answer.promise })
  expect(screen.getByRole('alert').textContent).toBe(en.updateFailed)
  expect(screen.getByLabelText<HTMLInputElement>(en.presetName).value).toBe('Updated helper')
  expect(saveNpc).toHaveBeenCalledExactlyOnceWith('npc-helper', { ...profile, name: 'Updated helper' }, 7)
})

it('confirms deletion explicitly and restores the management control when cancelled', async () => {
  const deleteNpc = vi.fn(() => Promise.resolve(true))
  render(<AgentPresetsSection {...actions} list={managedList} deleteNpc={deleteNpc} selectDefault={() => Promise.resolve(true)}
    t={key => en[key]} usePresetSettings={select => select(managedSettings)} />)
  await screen.findByRole('heading', { name: profile.name })
  chooseManagement('deletePreset')
  const confirmation = screen.getByRole('group', { name: en.deleteConfirm.replace('{name}', profile.name) })
  expect(within(confirmation).getByText(en.deleteDefaultHint.replace('{name}', en.presetStandardName))).toBeTruthy()
  expect(within(confirmation).getByText(en.deleteHint)).toBeTruthy()
  expect(document.activeElement).toBe(within(confirmation).getByRole('button', { name: en.cancel }))
  expect(deleteNpc).not.toHaveBeenCalled()
  fireEvent.click(within(confirmation).getByRole('button', { name: en.cancel }))
  expect(screen.queryByRole('group', { name: en.deleteConfirm.replace('{name}', profile.name) })).toBeNull()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: profile.name + ' · ' + en.managePreset }))
  expect(deleteNpc).not.toHaveBeenCalled()
})

it('removes the confirmed default, refreshes the roster, and returns focus without changing other presets', async () => {
  const other: NpcPresetProfile = { ...profile, name: 'Other helper' }
  const list = vi.fn().mockResolvedValueOnce(managedRows).mockResolvedValue([
    { id: 'standard', isDefault: true }, { id: 'npc-other', name: other.name, isDefault: false, npc: other },
  ])
  const deleteNpc = vi.fn<(id: string, revision: number, replacement?: string) => Promise<boolean>>()
  function Bench() {
    const [config, setConfig] = useState<ConfigFormSnapshot<PresetSettings>>({ ...managedSettings, value: {
      ...managedSettings.value, npcPresets: { 'npc-helper': profile, 'npc-other': other },
    } })
    deleteNpc.mockImplementation(async () => {
      setConfig({ ...managedSettings, revision: 8, value: { selectedDefault: 'standard', npcPresets: { 'npc-other': other } } })
      return true
    })
    return <AgentPresetsSection {...actions} list={list} deleteNpc={deleteNpc} selectDefault={() => Promise.resolve(true)}
      t={key => en[key]} usePresetSettings={select => select(config)} />
  }
  render(<Bench />)
  await screen.findByRole('heading', { name: profile.name })
  chooseManagement('deletePreset')
  fireEvent.click(screen.getByRole('button', { name: en.deletePreset }))
  await screen.findByText(en.deletedPreset.replace('{name}', profile.name))
  await screen.findByRole('heading', { name: other.name })
  expect(deleteNpc).toHaveBeenCalledExactlyOnceWith('npc-helper', 7, 'standard')
  expect(screen.queryByRole('heading', { name: profile.name })).toBeNull()
  expect(within(screen.getByRole('heading', { name: en.presetStandardName }).closest('li')!).getByText(en.currentDefault)).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: en.createPreset }))
})

it('retains the deletion confirmation on failure and refuses a stale confirmation revision', async () => {
  const deleteNpc = vi.fn(() => Promise.resolve(false))
  const props = { ...actions, list: managedList, deleteNpc, selectDefault: () => Promise.resolve(true), t: (key: keyof typeof en) => en[key] }
  const view = render(<AgentPresetsSection {...props} usePresetSettings={select => select(managedSettings)} />)
  await screen.findByRole('heading', { name: profile.name })
  chooseManagement('deletePreset')
  fireEvent.click(screen.getByRole('button', { name: en.deletePreset }))
  expect((await screen.findByRole('alert')).textContent).toBe(en.deleteFailed)
  expect(screen.getByRole('heading', { name: profile.name })).toBeTruthy()
  view.rerender(<AgentPresetsSection {...props} usePresetSettings={select => select({ ...managedSettings, revision: 8 })} />)
  expect(screen.getByRole('alert').textContent).toBe(en.settingsChanged)
  expect(screen.getByRole<HTMLButtonElement>('button', { name: en.deletePreset }).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: en.deletePreset }))
  expect(deleteNpc).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: en.cancel }))
  await screen.findByRole('heading', { name: profile.name })
})

it('does not delete the only available default or expose management in read-only settings', async () => {
  const deleteNpc = vi.fn(() => Promise.resolve(true))
  const saveNpc = vi.fn(() => Promise.resolve(true))
  const list = () => Promise.resolve([managedRows[2]!])
  const props = { ...actions, list, saveNpc, deleteNpc, selectDefault: () => Promise.resolve(true), t: (key: keyof typeof en) => en[key] }
  const view = render(<AgentPresetsSection {...props} usePresetSettings={select => select(managedSettings)} />)
  await screen.findByRole('heading', { name: profile.name })
  chooseManagement('deletePreset')
  expect(screen.getByText(en.noDefaultReplacement)).toBeTruthy()
  expect(screen.getByRole<HTMLButtonElement>('button', { name: en.deletePreset }).disabled).toBe(true)
  expect(deleteNpc).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: en.cancel }))
  view.rerender(<AgentPresetsSection {...props} usePresetSettings={select => select({ ...managedSettings, writable: false })} />)
  expect(screen.queryByRole('button', { name: profile.name + ' · ' + en.managePreset })).toBeNull()
  expect(screen.queryByRole('button', { name: en.createPreset })).toBeNull()
  expect(saveNpc).not.toHaveBeenCalled()
})

it('allows a broken managed definition to be repaired and copies plugin NPC definitions without editing their owner', async () => {
  const list = () => Promise.resolve([
    { ...managedRows[2]!, broken: 'Missing permission' },
    { id: 'declared-scout', name: 'Declared scout', isDefault: false, npc: { ...profile, name: 'Declared scout' } },
  ])
  render(<AgentPresetsSection {...actions} list={list} selectDefault={() => Promise.resolve(true)}
    t={key => en[key]} usePresetSettings={select => select(managedSettings)} />)
  await screen.findByRole('heading', { name: profile.name })
  chooseManagement('editPreset')
  expect(screen.getByLabelText<HTMLInputElement>(en.presetName).value).toBe(profile.name)
  fireEvent.click(screen.getByRole('button', { name: en.cancel }))
  await screen.findByRole('heading', { name: 'Declared scout' })
  fireEvent.click(screen.getByRole('button', { name: 'Declared scout · ' + en.managePreset }))
  expect(screen.queryByRole('menuitem', { name: en.editPreset })).toBeNull()
  expect(screen.queryByRole('menuitem', { name: en.deletePreset })).toBeNull()
  fireEvent.click(screen.getByRole('menuitem', { name: en.copyPreset }))
  expect(screen.getByLabelText<HTMLInputElement>(en.presetId).value).toBe('declared-scout-copy')
})

/** Exercise writes exposed by the real Settings slot, with only the injected public service ports replaced. */
function registeredWrites(snapshot: ConfigFormSnapshot<PresetSettings>, mutate: ConfigForm<PresetSettings>['mutate']): AgentPresetsInjected {
  let injected: AgentPresetsInjected | undefined
  const ctx = {
    effect: (effect: () => unknown) => { effect() },
    locale: { register: () => () => {}, bind: () => (key: keyof typeof en) => en[key] },
    configForms: { get: () => ({ getSnapshot: () => snapshot, mutate }) },
    remote: {}, uiWorkspace: { startSession: () => {} },
    slots: {
      inject: (_name: string, register: () => unknown) => register(),
      register: (options: { name: string; inject?: () => AgentPresetsInjected }) => {
        if (options.name === 'settings.section') injected = options.inject?.()
        return () => {}
      },
    },
  }
  apply(ctx as unknown as Context)
  if (injected === undefined) throw new Error('Preset Settings contribution was not registered')
  return injected
}

it('writes only the edited definition with its fixed revision and detaches readonly tool lists', async () => {
  const mutate = vi.fn<ConfigForm<PresetSettings>['mutate']>(() => Promise.resolve(true))
  const writes = registeredWrites(managedSettings, mutate)
  expect(await writes.saveNpc('npc-helper', profile, 7)).toBe(true)
  expect(mutate).toHaveBeenCalledExactlyOnceWith([{ op: 'set', path: ['npcPresets', 'npc-helper'], value: profile }], 7)
  const operation = mutate.mock.calls[0]?.[0][0]
  if (operation?.op !== 'set') throw new Error('Expected a definition write')
  expect((operation.value as { tools: string[] }).tools).not.toBe(profile.tools)
})

it('replaces the NPC directory to delete inherited profiles and commits the replacement default atomically', async () => {
  const other: NpcPresetProfile = { ...profile, name: 'Other helper', tools: [] }
  const snapshot = { ...managedSettings, base: { npcPresets: { 'npc-helper': profile } }, user: {}, value: {
    selectedDefault: 'npc-helper', npcPresets: { 'npc-helper': profile, 'npc-other': other },
  } }
  const mutate = vi.fn<ConfigForm<PresetSettings>['mutate']>(() => Promise.resolve(true))
  expect(await registeredWrites(snapshot, mutate).deleteNpc('npc-helper', 7, 'standard')).toBe(true)
  expect(mutate).toHaveBeenCalledExactlyOnceWith([
    { op: 'set', path: ['npcPresets'], value: { 'npc-other': other } },
    { op: 'set', path: ['selectedDefault'], value: 'standard' },
  ], 7)
  expect(snapshot.value.npcPresets).toEqual({ 'npc-helper': profile, 'npc-other': other })
})

it('keeps the selected default when removing a different definition and rejects stale or unsafe removals', async () => {
  const mutate = vi.fn<ConfigForm<PresetSettings>['mutate']>(() => Promise.resolve(true))
  const snapshot = { ...managedSettings, value: { selectedDefault: 'standard', npcPresets: { 'npc-helper': profile } } }
  const writes = registeredWrites(snapshot, mutate)
  expect(await writes.deleteNpc('npc-helper', 7)).toBe(true)
  expect(mutate).toHaveBeenCalledExactlyOnceWith([{ op: 'set', path: ['npcPresets'], value: {} }], 7)
  mutate.mockClear()
  expect(await writes.deleteNpc('npc-helper', 6)).toBe(false)
  expect(await writes.deleteNpc('absent', 7)).toBe(false)
  expect(await writes.deleteNpc('npc-helper', 7, 'npc-helper')).toBe(false)
  expect(await registeredWrites(managedSettings, mutate).deleteNpc('npc-helper', 7)).toBe(false)
  expect(await registeredWrites({ ...snapshot, writable: false }, mutate).deleteNpc('npc-helper', 7)).toBe(false)
  expect(mutate).not.toHaveBeenCalled()
})
