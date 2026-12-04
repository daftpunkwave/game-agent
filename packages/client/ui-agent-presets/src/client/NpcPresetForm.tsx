/**
 * Responsibilities: Create a reusable individual or type NPC preset from structured fields.
 * Contracts: The Host supplies model routes, permission presets, and known tools.
 * Constraints: Saving a definition does not assign a game account or deploy an NPC.
 */
import { useEffect, useState } from 'react'
import type { NpcPresetProfile } from '@game-agent/agent-preset-registry/types'
import { Button } from '@game-agent/client-ui-primitives'
import type { AgentPresetSettingsKey } from './locales.ts'
import css from './AgentPresetsSection.module.css'

export interface NpcPresetChoices {
  readonly models: readonly { provider: string; model: string; label: string }[]
  readonly permissions: readonly { value: string; name: string }[]
  readonly tools: readonly string[]
  readonly incomplete: boolean
}

interface Props {
  readonly taken: readonly string[]
  readonly loadChoices: () => Promise<NpcPresetChoices>
  readonly create: (id: string, profile: NpcPresetProfile) => Promise<boolean>
  readonly close: () => void
  readonly t: (key: AgentPresetSettingsKey) => string
}

const EMPTY_CHOICES: NpcPresetChoices = { models: [], permissions: [], tools: [], incomplete: false }
const INITIAL = {
  id: '', name: '', kind: 'individual' as NpcPresetProfile['kind'], game: '', description: '',
  objective: '', language: '', persona: '', executor: 'native' as NpcPresetProfile['executor'],
  model: '', permission: '', restrictTools: false,
}

/** Draw the authoring form with independently optional host defaults. */
export function NpcPresetForm({ taken, loadChoices, create, close, t }: Props) {
  const [draft, setDraft] = useState(INITIAL)
  const [choices, setChoices] = useState<NpcPresetChoices>()
  const [selectedTools, setTools] = useState<readonly string[]>([])
  const [toolSearch, setToolSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState(false)
  const change = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]): void => {
    setDraft(current => ({ ...current, [key]: value }))
  }
  useEffect(() => {
    let active = true
    void loadChoices().then(
      result => { if (active) setChoices(result) },
      () => { if (active) setChoices({ ...EMPTY_CHOICES, incomplete: true }) },
    )
    return () => { active = false }
  }, [loadChoices])

  const id = 'npc-' + draft.id.trim()
  const duplicate = taken.includes(id)
  const ready = draft.id.trim() !== '' && draft.name.trim() !== '' && draft.objective.trim() !== '' && !duplicate
  const available = choices ?? EMPTY_CHOICES
  const visibleTools = available.tools.filter(tool => tool.toLowerCase().includes(toolSearch.trim().toLowerCase()))
  const save = async (): Promise<void> => {
    if (saving || !ready) return
    setSaving(true)
    setFailure(false)
    const model = draft.model === '' ? undefined : available.models[Number(draft.model)]
    try {
      const saved = await create(id, {
        kind: draft.kind, name: draft.name.trim(), objective: draft.objective.trim(), executor: draft.executor,
        ...draft.description.trim() === '' ? {} : { description: draft.description.trim() },
        ...draft.game.trim() === '' ? {} : { game: draft.game.trim() },
        ...draft.language.trim() === '' ? {} : { language: draft.language.trim() },
        ...draft.persona.trim() === '' ? {} : { persona: draft.persona.trim() },
        ...model === undefined ? {} : { model: { provider: model.provider, model: model.model } },
        ...draft.permission === '' ? {} : { permissionPreset: draft.permission },
        ...draft.restrictTools ? { tools: selectedTools } : {},
      })
      if (saved) close()
      else setFailure(true)
    } catch { setFailure(true) }
    finally { setSaving(false) }
  }

  return (
    <form className={css.editor} onSubmit={event => { event.preventDefault(); void save() }}>
      <h3 className={css.name}>{t('createPreset')}</h3>
      <fieldset className={css.fields} disabled={saving}>
        <div className={css.fieldGrid}>
          <label>{t('presetId')}
            <input required value={draft.id} pattern="[a-z][a-z0-9]*(?:\x2d[a-z0-9]+)*" maxLength={64}
              placeholder="alliance-helper" spellCheck={false} onChange={event => { change('id', event.target.value) }} />
            {duplicate && <span role="alert" className={css.error}>{t('duplicatePreset')}</span>}
          </label>
          <label>{t('presetName')}
            <input required value={draft.name} maxLength={100} onChange={event => { change('name', event.target.value) }} />
          </label>
          <label>{t('npcKind')}
            <select value={draft.kind} onChange={event => { change('kind', event.target.value === 'type' ? 'type' : 'individual') }}>
              <option value="individual">{t('npcIndividual')}</option>
              <option value="type">{t('npcType')}</option>
            </select>
          </label>
          <label>{t('game')}
            <input value={draft.game} maxLength={120} onChange={event => { change('game', event.target.value) }} />
          </label>
        </div>
        <label>{t('description')}
          <input value={draft.description} maxLength={500} onChange={event => { change('description', event.target.value) }} />
        </label>
        <label>{t('objective')}
          <textarea required rows={2} value={draft.objective} maxLength={4000} onChange={event => { change('objective', event.target.value) }} />
        </label>
        <label>{t('persona')}
          <textarea rows={3} value={draft.persona} maxLength={8000} onChange={event => { change('persona', event.target.value) }} />
        </label>
        <div className={css.fieldGrid}>
          <label>{t('language')}
            <input value={draft.language} maxLength={80} onChange={event => { change('language', event.target.value) }} />
          </label>
          <label>{t('executor')}
            <select value={draft.executor} onChange={event => { change('executor', event.target.value === 'ptc' ? 'ptc' : 'native') }}>
              <option value="native">{t('presetStandardName')}</option>
              <option value="ptc">{t('presetPtcName')}</option>
            </select>
          </label>
          <label>{t('model')}
            <select value={draft.model} onChange={event => { change('model', event.target.value) }}>
              <option value="">{t('hostDefault')}</option>
              {available.models.map((model, index) => <option key={index} value={index}>{model.label}</option>)}
            </select>
          </label>
          <label>{t('permissions')}
            <select value={draft.permission} onChange={event => { change('permission', event.target.value) }}>
              <option value="">{t('hostDefault')}</option>
              {available.permissions.map(option => <option key={option.value} value={option.value}>{option.name}</option>)}
            </select>
          </label>
        </div>
        {choices === undefined && <p role="status" className={css.intro}>{t('optionsLoading')}</p>}
        {choices?.incomplete && <p role="status" className={css.intro}>{t('optionsUnavailable')}</p>}
        <label className={css.check}>
          <input type="checkbox" checked={draft.restrictTools} onChange={event => { change('restrictTools', event.target.checked) }} />
          {t('limitTools')}
        </label>
        {draft.restrictTools && (
          <div className={css.fields}>
            <label>{t('filterTools')}
              <input type="search" value={toolSearch} onChange={event => { setToolSearch(event.target.value) }} />
            </label>
            <div className={css.tools}>
              {visibleTools.map(tool => (
                <label className={css.check} key={tool}>
                  <input type="checkbox" checked={selectedTools.includes(tool)} onChange={event => {
                    setTools(current => event.target.checked ? [...current, tool] : current.filter(name => name !== tool))
                  }} />
                  <code>{tool}</code>
                </label>
              ))}
            </div>
            <p className={css.intro}>{t('toolPolicyHint')}</p>
          </div>
        )}
      </fieldset>
      {failure && <p className={css.error} role="alert">{t('createFailed')}</p>}
      <div className={css.actions}>
        <Button variant="outline" disabled={saving} onClick={close}>{t('cancel')}</Button>
        <Button variant="primary" type="submit" disabled={saving || !ready}>{saving ? t('saving') : t('savePreset')}</Button>
      </div>
    </form>
  )
}
