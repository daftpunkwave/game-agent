/**
 * Responsibilities: Contribute the NPC preset picker and the preset management page.
 * Contracts: Read the Host roster and write the preset registry's selectedDefault field.
 * Constraints: Follow the shared configuration mirror and the registered Remote methods.
 */
import type { Context } from '@game-agent/kernel'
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
    selectDefault: (preset, revision) => form.mutate([{ op: 'set', path: ['selectedDefault'], value: preset }], revision),
    createNpc: (id, { tools, ...profile }, revision) =>
      form.mutate([{ op: 'set', path: ['npcPresets', id], value: { ...profile, ...tools === undefined ? {} : { tools: [...tools] } } }], revision),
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
