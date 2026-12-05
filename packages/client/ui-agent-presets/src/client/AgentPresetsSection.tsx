/**
 * Responsibilities: Inspect NPC presets and manage their definitions and creation defaults.
 * Contracts: The Host supplies the roster, scoped tools, and revision-checked writable settings.
 * Constraints: Dedicated authoring views retain drafts; running NPCs keep their loaded preset revision.
 */
import { useEffect, useId, useRef, useState } from 'react'
import { isBuiltInPreset, presetDisplayText } from '@game-agent/agent-preset-registry/display'
import type { AgentPresetRow, NpcPresetProfile } from '@game-agent/agent-preset-registry/types'
import {
  Button, IconCheckOutlineRegular, IconCopyOutlineRegular, IconEditOutlineRegular,
  IconPlusOutlineRegular, IconTrashOutlineRegular, Menu,
} from '@game-agent/client-ui-primitives'
import type { ConfigForm, SettingsSectionOwnerProps } from '@game-agent/client-ui-settings/client'
import type { InjectFace } from '@game-agent/client-ui-slots'
import type { AgentPresetSettingsKey } from './locales.ts'
import { NpcPresetForm, type NpcPresetChoices, type NpcPresetFormMode, type NpcPresetFormSource } from './NpcPresetForm.tsx'
import { PresetTools } from './PresetTools.tsx'
import { usePresetRoster } from './preset-roster.ts'
import css from './AgentPresetsSection.module.css'

/** Editable fields from the preset registry's shared configuration form. */
export interface PresetSettings {
  selectedDefault?: string
  npcPresets?: Readonly<Record<string, NpcPresetProfile>>
}

/** Data and writes supplied by the Settings slot registration. */
export interface AgentPresetsInjected {
  hooks: { presetSettings: ConfigForm<PresetSettings> }
  list: () => Promise<readonly AgentPresetRow[]>
  selectDefault: (preset: string, revision: number) => Promise<boolean>
  saveNpc: (id: string, profile: NpcPresetProfile, revision: number) => Promise<boolean>
  deleteNpc: (id: string, revision: number, replacementDefault?: string) => Promise<boolean>
  loadNpcChoices: () => Promise<NpcPresetChoices>
  loadTools: (preset: string) => Promise<readonly string[]>
  startWithPreset: (id: string) => void
  t: (key: AgentPresetSettingsKey) => string
}

interface Editor {
  mode: NpcPresetFormMode
  initial?: NpcPresetFormSource
  revision: number
}

interface Deletion {
  id: string
  name: string
  revision: number
  current: boolean
  replacement?: { id: string; name: string }
}

/** Suggest a distinct, valid ID without modifying or selecting the source preset. */
function copyId(id: string, taken: readonly string[]): string {
  let slug = ''
  let separator = false
  for (const character of (id.startsWith('npc-') ? id.slice(4) : id).toLowerCase()) {
    if (character >= 'a' && character <= 'z' || character >= '0' && character <= '9') {
      if (separator) slug += '-'
      slug += character
      separator = false
    } else {
      separator = slug !== ''
    }
  }
  const first = slug.charCodeAt(0)
  const stem = first >= 97 && first <= 122 ? slug : 'preset'
  const occupied = new Set(taken)
  for (let index = 1; ; index++) {
    const suffix = index === 1 ? '-copy' : '-copy-' + index
    const prefix = stem.slice(0, 64 - suffix.length).split('-').filter(Boolean).join('-')
    const candidate = 'npc-' + prefix + suffix
    if (!occupied.has(candidate)) return candidate
  }
}

/** Render unboxed preset rows with scoped tools and revision-checked management actions. */
export function AgentPresetsSection({
  close, usePresetSettings, list, selectDefault, saveNpc, deleteNpc, loadNpcChoices, loadTools, startWithPreset, t,
}: SettingsSectionOwnerProps & InjectFace<AgentPresetsInjected>) {
  const settings = usePresetSettings(value => value)
  const groupId = useId()
  const { roster, retry } = usePresetRoster(list, settings.revision)
  const [saving, setSaving] = useState<string>()
  const [saveFailed, setSaveFailed] = useState(false)
  const [editor, setEditor] = useState<Editor>()
  const [deletion, setDeletion] = useState<Deletion>()
  const [deleteFailed, setDeleteFailed] = useState(false)
  const [menu, setMenu] = useState<string>()
  const [notice, setNotice] = useState<{ key: 'createdPreset' | 'updatedPreset' | 'copiedPreset' | 'deletedPreset'; name: string }>()
  const createTrigger = useRef<HTMLButtonElement>(null)
  const rosterHeading = useRef<HTMLHeadingElement>(null)
  const cancelDeletion = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<string>()

  useEffect(() => {
    if (editor !== undefined || deletion !== undefined || saving !== undefined || roster.status === 'loading' || returnFocus.current === undefined) return
    const previous = document.getElementById(returnFocus.current)
    const trigger = previous instanceof HTMLButtonElement ? previous : createTrigger.current
    // A saved revision refreshes the roster and temporarily disables its actions.
    // If permissions removed those controls, return to the readable roster heading.
    const target = trigger !== null && !trigger.disabled ? trigger
      : !settings.writable || settings.status === 'unavailable' || roster.status === 'error' ? rosterHeading.current : null
    if (target === null) return
    returnFocus.current = undefined
    target.focus()
  }, [editor, deletion, roster.status, settings.revision, settings.status, settings.writable, saving])
  useEffect(() => { if (deletion !== undefined) cancelDeletion.current?.focus() }, [deletion])

  const presets = roster.status === 'ready' ? roster.presets : []
  const taken = [...presets.map(row => row.id), ...Object.keys(settings.value?.npcPresets ?? {})]
  const selectedDefault = settings.value?.selectedDefault
  const canWrite = settings.status === 'ready' && settings.writable && settings.revision !== undefined
  const groups = [
    { label: 'builtIn', rows: presets.filter(isBuiltInPreset) },
    { label: 'custom', rows: presets.filter(row => !isBuiltInPreset(row)) },
  ] as const
  const managementId = (id: string): string => `${groupId}-${id}-manage`

  const openEditor = (mode: NpcPresetFormMode, row?: AgentPresetRow): void => {
    if (!canWrite || settings.revision === undefined || saving !== undefined) return
    const managed = row === undefined ? undefined : settings.value?.npcPresets?.[row.id]
    const profile = managed ?? row?.npc
    if (mode !== 'create' && (row === undefined || profile === undefined || mode === 'edit' && managed === undefined)) return
    returnFocus.current = row === undefined ? `${groupId}-create` : managementId(row.id)
    setMenu(undefined)
    setNotice(undefined)
    const initial = row === undefined || profile === undefined ? undefined : {
      id: mode === 'copy' ? copyId(row.id, taken) : row.id,
      profile: mode === 'copy' ? { ...profile, name: t('copyName').replace('{name}', profile.name).slice(0, 100) } : profile,
    }
    setEditor({ mode, revision: settings.revision, ...initial === undefined ? {} : { initial } })
  }

  const saveDefault = async (id: string): Promise<void> => {
    if (!canWrite || settings.revision === undefined || saving !== undefined) return
    setSaveFailed(false)
    setSaving(id)
    try { setSaveFailed(!await selectDefault(id, settings.revision)) }
    catch { setSaveFailed(true) }
    finally { setSaving(undefined) }
  }

  const askDeletion = (row: AgentPresetRow, current: boolean): void => {
    if (!canWrite || settings.revision === undefined || !Object.hasOwn(settings.value?.npcPresets ?? {}, row.id)) return
    const replacement = current
      ? presets.find(candidate => candidate.id !== row.id && candidate.broken === undefined && isBuiltInPreset(candidate))
        ?? presets.find(candidate => candidate.id !== row.id && candidate.broken === undefined)
      : undefined
    returnFocus.current = managementId(row.id)
    setMenu(undefined)
    setDeleteFailed(false)
    setNotice(undefined)
    setDeletion({ id: row.id, name: presetDisplayText(row, t).name, revision: settings.revision, current,
      ...replacement === undefined ? {} : { replacement: { id: replacement.id, name: presetDisplayText(replacement, t).name } } })
  }

  const remove = async (): Promise<void> => {
    if (deletion === undefined || !canWrite || saving !== undefined || settings.revision !== deletion.revision
      || deletion.current && deletion.replacement === undefined) return
    setSaving(deletion.id)
    setDeleteFailed(false)
    try {
      if (await deleteNpc(deletion.id, deletion.revision, deletion.replacement?.id)) {
        setNotice({ key: 'deletedPreset', name: deletion.name })
        setDeletion(undefined)
      } else setDeleteFailed(true)
    } catch { setDeleteFailed(true) }
    finally { setSaving(undefined) }
  }

  if (editor !== undefined) return (
    <NpcPresetForm mode={editor.mode} initial={editor.initial} taken={taken} loadChoices={loadNpcChoices}
      writable={canWrite} stale={settings.revision !== editor.revision}
      save={async (id, profile) => {
        if (!canWrite || settings.revision !== editor.revision) return false
        const saved = await saveNpc(id, profile, editor.revision)
        if (saved) setNotice({ key: editor.mode === 'edit' ? 'updatedPreset' : editor.mode === 'copy' ? 'copiedPreset' : 'createdPreset', name: profile.name })
        return saved
      }}
      close={() => { setEditor(undefined) }} t={t} />
  )

  return (
    <section className={css.section}>
      <header className={css.pageHeading}>
        <h2 ref={rosterHeading} tabIndex={-1} className={css.title}>{t('title')}</h2>
        <p className={css.intro}>{t('intro')}</p>
      </header>
      {notice !== undefined && <p role="status" className={css.savedNotice}>{t(notice.key).replace('{name}', notice.name)}</p>}
      {roster.status === 'loading' && <p role="status" className={css.intro}>{t('loading')}</p>}
      {roster.status === 'error' && (
        <div className={css.status}>
          <p role="alert" className={css.error}>{t('loadFailed')}</p>
          <Button size="sm" variant="outline" onClick={retry}>{t('retry')}</Button>
        </div>
      )}
      {roster.status === 'ready' && presets.length === 0 && <p className={css.intro}>{t('empty')}</p>}
      {presets.length > 0 && settings.status !== 'loading' && !settings.writable && <p className={css.intro}>{t('readOnly')}</p>}
      {saveFailed && <p role="alert" className={css.error}>{t('saveFailed')}</p>}
      {deletion !== undefined && (
        <section className={css.confirmation} role="group" aria-labelledby={`${groupId}-delete-title`} aria-describedby={`${groupId}-delete-hint`}>
          <h3 id={`${groupId}-delete-title`} className={css.name}>{t('deleteConfirm').replace('{name}', deletion.name)}</h3>
          <p id={`${groupId}-delete-hint`} className={css.hint}>{t('deleteHint')}</p>
          {deletion.replacement !== undefined && <p className={css.hint}>{t('deleteDefaultHint').replace('{name}', deletion.replacement.name)}</p>}
          {deletion.current && deletion.replacement === undefined && <p className={css.error}>{t('noDefaultReplacement')}</p>}
          {settings.revision !== deletion.revision && <p role="alert" className={css.error}>{t('settingsChanged')}</p>}
          {!settings.writable && <p role="alert" className={css.error}>{t('readOnly')}</p>}
          {deleteFailed && settings.revision === deletion.revision && <p role="alert" className={css.error}>{t('deleteFailed')}</p>}
          <div className={css.actions}>
            <Button ref={cancelDeletion} variant="outline" disabled={saving !== undefined} onClick={() => { setDeletion(undefined) }}>{t('cancel')}</Button>
            <Button variant="outline" className={css.destructive} disabled={saving !== undefined || !canWrite
              || settings.revision !== deletion.revision || deletion.current && deletion.replacement === undefined}
              onClick={() => { void remove() }}>{saving === deletion.id ? t('deleting') : t('deletePreset')}</Button>
          </div>
        </section>
      )}
      {groups.map(({ label, rows }) => rows.length > 0 && (
        <section key={label} className={css.group}>
          <h3 id={`${groupId}-${label}`} className={css.groupTitle}>{t(label)}</h3>
          <ul className={css.presetList} aria-labelledby={`${groupId}-${label}`}>
            {rows.map(row => {
              const { name, description } = presetDisplayText(row, t)
              const current = selectedDefault === undefined ? row.isDefault : selectedDefault === row.id
              const nameId = `${groupId}-${row.id}-name`
              const managed = settings.value?.npcPresets?.[row.id]
              const copyable = managed !== undefined || row.npc !== undefined
              return (
                <li key={row.id} className={css.presetRow} aria-labelledby={nameId}>
                  <div className={css.rowBody}>
                    <div className={css.heading}>
                      <h4 id={nameId} className={css.name}>{name}</h4>
                      <code className={css.id}>{row.id}</code>
                    </div>
                    {description && <p className={css.description}>{description}</p>}
                    {row.npc !== undefined && (
                      <div className={css.npcSummary}>
                        <span>{t(row.npc.kind === 'type' ? 'npcType' : 'npcIndividual')}</span>
                        {row.npc.game && <span>{row.npc.game}</span>}
                        <p className={css.description}>{row.npc.objective}</p>
                      </div>
                    )}
                  </div>
                  <div className={css.rowActions}>
                    {current && (
                      <span className={css.defaultLabel}>
                        <IconCheckOutlineRegular size={14} aria-hidden="true" />{t('currentDefault')}
                      </span>
                    )}
                    {row.broken !== undefined && <span className={css.error}>{t('unavailable')}</span>}
                    {row.npc !== undefined && row.broken === undefined && (
                      <Button size="sm" variant="outline" aria-label={name + ' · ' + t('startWithPreset')}
                        disabled={saving !== undefined || deletion !== undefined}
                        onClick={() => { startWithPreset(row.id); close() }}>{t('startWithPreset')}</Button>
                    )}
                    {!current && row.broken === undefined && settings.writable && (
                      <Button size="sm" variant="outline" disabled={saving !== undefined || !canWrite || deletion !== undefined}
                        aria-label={`${name} · ${t('setDefault')}`} onClick={() => { void saveDefault(row.id) }}>
                        {saving === row.id ? t('saving') : t('setDefault')}
                      </Button>
                    )}
                    {settings.writable && copyable && (
                      <Menu open={menu === row.id} compact portal align="end" autoFocus onClose={() => { setMenu(undefined) }}
                        anchor={<Button id={managementId(row.id)} size="sm" className={css.manageButton}
                          aria-label={`${name} · ${t('managePreset')}`}
                          aria-haspopup="menu" aria-expanded={menu === row.id}
                          disabled={!canWrite || saving !== undefined || deletion !== undefined}
                          onClick={() => { setMenu(value => value === row.id ? undefined : row.id) }}>{t('managePreset')}</Button>}
                        items={[
                          ...managed === undefined ? [] : [{ id: 'edit', label: t('editPreset'), icon: <IconEditOutlineRegular size={16} /> }],
                          { id: 'copy', label: t('copyPreset'), icon: <IconCopyOutlineRegular size={16} /> },
                          ...managed === undefined ? [] : [
                            { type: 'separator' as const, id: 'delete-divider' },
                            { id: 'delete', label: t('deletePreset'), icon: <IconTrashOutlineRegular size={16} />, danger: true },
                          ],
                        ]}
                        onSelect={action => {
                          if (action === 'edit' || action === 'copy') openEditor(action, row)
                          else if (action === 'delete') askDeletion(row, current)
                        }} />
                    )}
                  </div>
                  {row.broken === undefined && <PresetTools preset={row.id} name={name} load={loadTools} t={t} />}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {settings.writable && (
        <footer className={css.createFooter}>
          <p className={css.hint}>{t('createHint')}</p>
          <Button id={`${groupId}-create`} ref={createTrigger} variant="primary" icon={<IconPlusOutlineRegular size={14} />}
            disabled={!canWrite || roster.status !== 'ready' || saving !== undefined || deletion !== undefined}
            onClick={() => { openEditor('create') }}>{t('createPreset')}</Button>
        </footer>
      )}
    </section>
  )
}
