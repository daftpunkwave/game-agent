/**
 * Responsibilities: Contribute the NPC preset picker and the preset management page.
 * Contracts: Read the Host roster and manage NPC definitions and defaults through revision-checked settings writes.
 * Constraints: Follow the shared configuration mirror and the registered Remote methods.
 */
import type { Context } from '@game-agent/kernel'
import type { NpcPresetProfile } from '@game-agent/agent-preset-registry/types'
import type {} from '@game-agent/api-remotes/client'
import type {} from '@game-agent/client-locale/client'
import type {} from '@game-agent/client-ui-renderer/client'
import type {} from '@game-agent/client-ui-settings/client'
import type {} from '@game-agent/client-ui-workspace/client'
import { AgentPresetsSection, type AgentPresetsInjected, type PresetSettings } from './AgentPresetsSection.tsx'
import { AgentPresetPicker } from './AgentPresetPicker.tsx'
import { en, zh, type AgentPresetSettingsKey } from './locales.ts'

const NS = 'settings.agentPresets'
const SECTION_ID = 'agent-presets'

declare module '@game-agent/client-ui-slots' {
  interface LocaleNamespaceMap {
    'settings.agentPresets': AgentPresetSettingsKey
  }
}

/** Detach readonly tool lists for JSON configuration writes without losing optional fields. */
function npcPresetValue({ tools, ...profile }: NpcPresetProfile) {
  return { ...profile, ...tools === undefined ? {} : { tools: [...tools] } }
}

/** Services used by the settings contribution. */
export const inject = ['slots', 'locale', 'configForms', 'remote', 'remote.agentPresets', 'remote.session', 'remote.permissionPresets', 'uiWorkspace']

/** Mount the localized preset roster and its default control. */
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'ui-agent-presets: dictionaries')
  const t = ctx.locale.bind(NS)
  const form = ctx.configForms.get<PresetSettings>(SECTION_ID)
  const injected: AgentPresetsInjected = {
    hooks: { presetSettings: form },
    startWithPreset: (agentPreset) => { ctx.uiWorkspace.startSession(undefined, { agentPreset }) },
    list: async () => {
      const response = await ctx.remote.agentPresets.list()
      if (!response.ok) throw new Error(response.error.message)
      return response.value.presets
    },
    loadTools: async (preset) => {
      const response = await ctx.remote.agentPresets.availableTools(preset)
      if (!response.ok) throw new Error(response.error.message)
      return response.value
    },
    selectDefault: (preset, revision) => form.mutate([{ op: 'set', path: ['selectedDefault'], value: preset }], revision),
    saveNpc: (id, profile, revision) =>
      form.mutate([{ op: 'set', path: ['npcPresets', id], value: npcPresetValue(profile) }], revision),
    deleteNpc: (id, revision, replacementDefault) => {
      const snapshot = form.getSnapshot()
      const profiles = snapshot.value?.npcPresets
      if (!snapshot.writable || snapshot.revision !== revision || profiles === undefined || !Object.hasOwn(profiles, id)
        || replacementDefault === id || snapshot.value?.selectedDefault === id && replacementDefault === undefined) return Promise.resolve(false)
      const remaining = Object.fromEntries(Object.entries(profiles).filter(([key]) => key !== id)
        .map(([key, profile]) => [key, npcPresetValue(profile)]))
      // Unsetting a nested key restores an inherited definition. Replace the directory
      // so removal remains effective, and commit any default replacement atomically.
      return form.mutate([
        { op: 'set', path: ['npcPresets'], value: remaining },
        ...replacementDefault === undefined ? [] : [{ op: 'set' as const, path: ['selectedDefault'], value: replacementDefault }],
      ], revision)
    },
    loadNpcChoices: async () => {
      const [modelCatalog, permissionCatalog, toolNames] = await Promise.all([
        ctx.remote.session.modelCatalog(), ctx.remote.permissionPresets.catalog(), ctx.remote.agentPresets.tools(),
      ])
      return {
        models: modelCatalog.ok ? modelCatalog.value.groups.flatMap(group => group.models.map(model => ({
          provider: group.id, model: model.id, label: group.name + ' / ' + model.name,
        }))) : [],
        permissions: permissionCatalog.ok ? permissionCatalog.value.defaultOptions : [],
        tools: toolNames.ok ? toolNames.value : [],
        incomplete: !modelCatalog.ok || !permissionCatalog.ok || !toolNames.ok,
      }
    },
    t,
  }
  ctx.effect(() => ctx.slots.inject('conversation.hero.agentPreset', () => ctx.slots.register({
    name: 'conversation.hero.agentPreset',
    inject: () => ({ hooks: injected.hooks, list: injected.list, t }),
  }, AgentPresetPicker)), 'ui-agent-presets: NPC creation preset picker')
  ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section', id: SECTION_ID, order: 12, locale: NS, label: () => t('title'), inject: () => injected,
  }, AgentPresetsSection)), 'ui-agent-presets: settings page')
}
