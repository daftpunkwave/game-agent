/**
 * Responsibilities: Show available Agent presets and save a new-session default.
 * Contracts: The Host supplies the roster, activation status, and writable settings revision.
 * Constraints: A default change does not switch any open session's preset.
 */
import { useEffect, useState } from 'react'
import { isBuiltInPreset, presetDisplayText } from '@game-agent/agent-preset-registry/display'
import type { AgentPresetRow, NpcPresetProfile } from '@game-agent/agent-preset-registry/types'
import { Button } from '@game-agent/client-ui-primitives'
import type { ConfigForm, SettingsSectionOwnerProps } from '@game-agent/client-ui-settings/client'
import type { InjectFace } from '@game-agent/client-ui-slots'
import type { AgentPresetSettingsKey } from './locales.ts'
import { NpcPresetForm, type NpcPresetChoices } from './NpcPresetForm.tsx'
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
  createNpc: (id: string, profile: NpcPresetProfile, revision: number) => Promise<boolean>
  loadNpcChoices: () => Promise<NpcPresetChoices>
  startWithPreset: (id: string) => void
  t: (key: AgentPresetSettingsKey) => string
}

type Roster = { status: 'loading' | 'error' } | { status: 'ready'; presets: readonly AgentPresetRow[] }

/** Render the Host roster grouped by the origin of its display metadata. */
export function AgentPresetsSection({
  close, usePresetSettings, list, selectDefault, createNpc, loadNpcChoices, startWithPreset, t,
}: SettingsSectionOwnerProps & InjectFace<AgentPresetsInjected>) {
  const settings = usePresetSettings(value => value)
  const [roster, setRoster] = useState<Roster>({ status: 'loading' })
  const [retry, setRetry] = useState(0)
  const [saving, setSaving] = useState<string>()
  const [saveFailed, setSaveFailed] = useState(false)
  const [creating, setCreating] = useState(false)
  useEffect(() => {
    let current = true
    void list().then(presets => {
      if (current) setRoster({ status: 'ready', presets })
    }, () => {
      if (current) setRoster({ status: 'error' })
    })
    return () => { current = false }
  }, [list, retry, settings.revision])

  const save = async (id: string): Promise<void> => {
    if (!settings.writable || settings.revision === undefined || saving !== undefined) return
    setSaveFailed(false)
    setSaving(id)
    try { setSaveFailed(!await selectDefault(id, settings.revision)) }
    catch { setSaveFailed(true) }
    finally { setSaving(undefined) }
  }

  const presets = roster.status === 'ready' ? roster.presets : []
  const selectedDefault = settings.value?.selectedDefault
  const groups = [
    { label: 'builtIn', rows: presets.filter(isBuiltInPreset) },
    { label: 'custom', rows: presets.filter(row => !isBuiltInPreset(row)) },
  ] as const

  return (
    <section className={css.section}>
      <div className={css.pageHeading}>
        <h2 className={css.title}>{t('title')}</h2>
        {settings.writable && !creating && (
          <Button variant="primary" disabled={settings.revision === undefined || roster.status !== 'ready'}
            onClick={() => { setCreating(true) }}>
            {t('createPreset')}
          </Button>
        )}
      </div>
      <p className={css.intro}>{t('intro')}</p>
      {creating && (
        <NpcPresetForm taken={[...presets.map(row => row.id), ...Object.keys(settings.value?.npcPresets ?? {})]}
          loadChoices={loadNpcChoices}
          create={(id, profile) => settings.writable && settings.revision !== undefined
            ? createNpc(id, profile, settings.revision) : Promise.resolve(false)}
          close={() => { setCreating(false) }} t={t} />
      )}
      {roster.status === 'loading' && <p role="status" className={css.intro}>{t('loading')}</p>}
      {roster.status === 'error' && (
        <div className={css.status}>
          <p role="alert" className={css.error}>{t('loadFailed')}</p>
          <Button size="sm" variant="outline" onClick={() => { setRoster({ status: 'loading' }); setRetry(value => value + 1) }}>
            {t('retry')}
          </Button>
        </div>
      )}
      {roster.status === 'ready' && presets.length === 0 && <p className={css.intro}>{t('empty')}</p>}
      {presets.length > 0 && settings.status !== 'loading' && !settings.writable && <p className={css.intro}>{t('readOnly')}</p>}
      {saveFailed && <p role="alert" className={css.error}>{t('saveFailed')}</p>}
      {groups.map(({ label, rows }) => rows.length > 0 && (
        <section key={label} className={css.group}>
          <h3 className={css.groupTitle}>{t(label)}</h3>
          <ul className={css.cards}>
            {rows.map(row => {
              const { name, description } = presetDisplayText(row, t)
              const current = selectedDefault === undefined ? row.isDefault : selectedDefault === row.id
              return (
                <li key={row.id} className={css.card}>
                  <div className={css.heading}>
                    <h4 className={css.name}>{name}</h4>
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
                  <div className={css.status}>
                    {current && <span className={css.defaultLabel}>{t('currentDefault')}</span>}
                    {row.broken !== undefined && <span className={css.error}>{t('unavailable')}</span>}
                    {row.npc !== undefined && row.broken === undefined && (
                      <Button size="sm" variant="outline" aria-label={name + ' · ' + t('startWithPreset')}
                        onClick={() => { startWithPreset(row.id); close() }}>
                        {t('startWithPreset')}
                      </Button>
                    )}
                    {!current && row.broken === undefined && settings.writable && (
                      <Button size="sm" variant="outline" disabled={saving !== undefined} aria-label={`${name} · ${t('setDefault')}`}
                        onClick={() => { void save(row.id) }}>
                        {saving === row.id ? t('saving') : t('setDefault')}
                      </Button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </section>
  )
}
