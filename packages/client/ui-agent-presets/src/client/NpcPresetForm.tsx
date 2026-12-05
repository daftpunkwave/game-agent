/**
 * Responsibilities: Create, edit, or copy an NPC preset in a dedicated Settings view.
 * Contracts: Editing keeps the preset ID; saved runtime choices survive unavailable Host catalogs.
 * Constraints: Saving does not deploy an NPC; failed or conflicting writes retain the authoring draft.
 */
import { useEffect, useId, useRef, useState } from 'react'
import type { NpcPresetProfile } from '@game-agent/agent-preset-registry/types'
import { Button, IconChevronLeftOutlineRegular } from '@game-agent/client-ui-primitives'
import type { AgentPresetSettingsKey } from './locales.ts'
import css from './AgentPresetsSection.module.css'

export interface NpcPresetChoices {
  readonly models: readonly { provider: string; model: string; label: string }[]
  readonly permissions: readonly { value: string; name: string }[]
  readonly tools: readonly string[]
  readonly incomplete: boolean
}

export type NpcPresetFormMode = 'create' | 'edit' | 'copy'

export interface NpcPresetFormSource {
  readonly id: string
  readonly profile: NpcPresetProfile
}

interface Props {
  readonly mode: NpcPresetFormMode
  readonly initial?: NpcPresetFormSource | undefined
  readonly taken: readonly string[]
  readonly loadChoices: () => Promise<NpcPresetChoices>
  readonly save: (id: string, profile: NpcPresetProfile) => Promise<boolean>
  readonly writable: boolean
  readonly stale: boolean
  readonly close: () => void
  readonly t: (key: AgentPresetSettingsKey) => string
}

const EMPTY_CHOICES: NpcPresetChoices = { models: [], permissions: [], tools: [], incomplete: false }

function initialDraft(initial: NpcPresetFormSource | undefined) {
  const profile = initial?.profile
  return {
    id: initial?.id.replace(/^npc-/, '') ?? '', name: profile?.name ?? '',
    kind: profile?.kind ?? 'individual', game: profile?.game ?? '', description: profile?.description ?? '',
    objective: profile?.objective ?? '', language: profile?.language ?? '', persona: profile?.persona ?? '',
    executor: profile?.executor ?? 'native', model: profile?.model, permission: profile?.permissionPreset ?? '',
    restrictTools: profile?.tools !== undefined,
  }
}

/** Model identity is independent of its catalog position or display label. */
function modelKey(model: NonNullable<NpcPresetProfile['model']>): string {
  return JSON.stringify([model.provider, model.model])
}

/** Draw grouped authoring fields with a scrollable body and persistent Cancel / Save actions. */
export function NpcPresetForm({ mode, initial, taken, loadChoices, save, writable, stale, close, t }: Props) {
  const [draft, setDraft] = useState(() => initialDraft(initial))
  const [choices, setChoices] = useState<NpcPresetChoices>()
  const [selectedTools, setTools] = useState<readonly string[]>(() => [...initial?.profile.tools ?? []])
  const [toolSearch, setToolSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState(false)
  const firstInput = useRef<HTMLInputElement>(null)
  const idHelp = useId()
  const change = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]): void => {
    setDraft(current => ({ ...current, [key]: value }))
  }
  useEffect(() => { firstInput.current?.focus() }, [])
  useEffect(() => {
    let active = true
    void loadChoices().then(
      result => { if (active) setChoices(result) },
      () => { if (active) setChoices({ ...EMPTY_CHOICES, incomplete: true }) },
    )
    return () => { active = false }
  }, [loadChoices])

  const editing = mode === 'edit'
  const suffix = draft.id.trim()
  const id = editing ? initial?.id ?? '' : 'npc-' + suffix
  const duplicate = !editing && taken.includes(id)
  const validId = suffix.length <= 64 && /^[a-z][a-z0-9-]*$/.test(suffix)
    && !suffix.endsWith('-') && !suffix.includes('--')
  const ready = (editing ? initial !== undefined : validId)
    && draft.name.trim() !== '' && draft.objective.trim() !== '' && !duplicate
  const available = choices ?? EMPTY_CHOICES
  const assignedModel = draft.model
  const models = assignedModel !== undefined && !available.models.some(model => modelKey(model) === modelKey(assignedModel))
    ? [{ ...assignedModel, label: assignedModel.provider + ' / ' + assignedModel.model + ' · ' + t('savedOption') }, ...available.models]
    : available.models
  const permissions = draft.permission !== '' && !available.permissions.some(option => option.value === draft.permission)
    ? [{ value: draft.permission, name: draft.permission + ' · ' + t('savedOption') }, ...available.permissions]
    : available.permissions
  const tools = [...new Set([...available.tools, ...selectedTools])]
  const visibleTools = tools.filter(tool => tool.toLowerCase().includes(toolSearch.trim().toLowerCase()))
  const titleKey = mode === 'create' ? 'createPreset' : editing ? 'editPreset' : 'copyPreset'
  const submit = async (): Promise<void> => {
    if (saving || !ready || !writable || stale) return
    setSaving(true)
    setFailure(false)
    try {
      const saved = await save(id, {
        kind: draft.kind, name: draft.name.trim(), objective: draft.objective.trim(), executor: draft.executor,
        ...draft.description.trim() === '' ? {} : { description: draft.description.trim() },
        ...draft.game.trim() === '' ? {} : { game: draft.game.trim() },
        ...draft.language.trim() === '' ? {} : { language: draft.language.trim() },
        ...draft.persona.trim() === '' ? {} : { persona: draft.persona.trim() },
        ...assignedModel === undefined ? {} : { model: { provider: assignedModel.provider, model: assignedModel.model } },
        ...draft.permission === '' ? {} : { permissionPreset: draft.permission },
        ...draft.restrictTools ? { tools: [...selectedTools] } : {},
      })
      if (saved) close()
      else setFailure(true)
    } catch { setFailure(true) }
    finally { setSaving(false) }
  }

  return (
    <form className={css.editor} aria-label={t(titleKey)} aria-busy={saving}
      onSubmit={event => { event.preventDefault(); void submit() }}>
      <header className={css.editorHeading}>
        <Button variant="ghost" size="sm" className={css.backButton} icon={<IconChevronLeftOutlineRegular size={14} />}
          disabled={saving} onClick={close}>{t('back')}</Button>
        <h2 className={css.title}>{t(titleKey)}</h2>
      </header>
      <fieldset className={css.fieldScroll} disabled={saving}>
        <section className={css.fields}>
          <h3 className={css.groupTitle}>{t('identity')}</h3>
          <div className={css.fieldGrid}>
            <label>{t('presetName')}
              <input ref={firstInput} required value={draft.name} maxLength={100} onChange={event => { change('name', event.target.value) }} />
            </label>
            <label>{t('presetId')}
              <input required readOnly={editing} value={draft.id} pattern="[a-z][a-z0-9\x2d]*" maxLength={64}
                aria-label={t('presetId')} aria-describedby={idHelp} aria-invalid={duplicate || undefined}
                placeholder="alliance-helper" spellCheck={false} onChange={event => { change('id', event.target.value) }} />
              <span id={idHelp} className={css.hint}>{t(editing ? 'idLocked' : 'idHint')}</span>
              {duplicate && <span role="alert" className={css.error}>{t('duplicatePreset')}</span>}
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
        </section>
        <section className={css.fields}>
          <h3 className={css.groupTitle}>{t('behavior')}</h3>
          <label>{t('objective')}
            <textarea required rows={2} value={draft.objective} maxLength={4000} onChange={event => { change('objective', event.target.value) }} />
          </label>
          <label>{t('persona')}
            <textarea rows={3} value={draft.persona} maxLength={8000} onChange={event => { change('persona', event.target.value) }} />
          </label>
        </section>
        <details className={css.runtimeOptions}>
          <summary>{t('runtimeOptions')}</summary>
          <div className={css.fields}>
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
                <select value={assignedModel === undefined ? '' : modelKey(assignedModel)} onChange={event => {
                  change('model', models.find(model => modelKey(model) === event.target.value))
                }}>
                  <option value="">{t('hostDefault')}</option>
                  {models.map(model => <option key={modelKey(model)} value={modelKey(model)}>{model.label}</option>)}
                </select>
              </label>
              <label>{t('permissions')}
                <select value={draft.permission} onChange={event => { change('permission', event.target.value) }}>
                  <option value="">{t('hostDefault')}</option>
                  {permissions.map(option => <option key={option.value} value={option.value}>{option.name}</option>)}
                </select>
              </label>
            </div>
            {choices === undefined && <p role="status" className={css.hint}>{t('optionsLoading')}</p>}
            {choices?.incomplete && <p role="status" className={css.hint}>{t('optionsUnavailable')}</p>}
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
                      <code>{tool}</code>{' '}
                      {!available.tools.includes(tool) && <span className={css.hint}>{t('savedOption')}</span>}
                    </label>
                  ))}
                </div>
                {visibleTools.length === 0 && <p className={css.hint}>{t(tools.length === 0 ? 'noTools' : 'noToolMatches')}</p>}
                <p className={css.hint}>{t('toolPolicyHint')}</p>
              </div>
            )}
          </div>
        </details>
      </fieldset>
      <footer className={css.editorFooter}>
        {stale && <p className={css.error} role="alert">{t('settingsChanged')}</p>}
        {!writable && <p className={css.error} role="alert">{t('readOnly')}</p>}
        {failure && !stale && <p className={css.error} role="alert">{t(editing ? 'updateFailed' : 'createFailed')}</p>}
        <div className={css.actions}>
          <Button variant="outline" disabled={saving} onClick={close}>{t('cancel')}</Button>
          <Button variant="primary" type="submit" disabled={saving || !ready || !writable || stale}>
            {saving ? t('saving') : t(editing ? 'saveChanges' : 'savePreset')}
          </Button>
        </div>
      </footer>
    </form>
  )
}
