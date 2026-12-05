/** The editable NPC schema and its scoped prompt and tool policy. */
import type { Context } from '@game-agent/kernel'
import type {} from '@game-agent/system-prompt'
import type {} from '@game-agent/tools'
import z from '@game-agent/schema'
import type { NpcPresetProfile } from './types.ts'

const requiredText = (max: number) => z.string().pattern(/\S/).max(max).required()

/** This schema contains operator-authored data, never Loader expressions or arbitrary plugin names. */
export const npcPresetProfile = z.object({
  kind: z.union(['individual', 'type']).required(),
  name: requiredText(100),
  objective: requiredText(4000),
  description: z.string().max(500),
  game: z.string().max(120),
  language: z.string().max(80),
  persona: z.string().max(8000),
  executor: z.union(['native', 'ptc']).required(),
  // Omission inherits the Host model; Schema.object must not supply an empty model override.
  model: z.object({ provider: requiredText(120), model: requiredText(240) }).extra('default', undefined),
  permissionPreset: requiredText(120).required(false),
  tools: z.array(requiredText(120)).max(256).extra('default', undefined),
}) as z<NpcPresetProfile>

/** IDs beginning with npc- belong to the managed NPC directory when its config supplies them. */
export const NPC_PRESET_ID = /^npc-[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

/** Install prompt and tool restrictions on this preset generation's scope. */
export function installNpcProfile(ctx: Context, profile: NpcPresetProfile): void {
  const prompt = ctx.get('systemPrompt')
  if (prompt === undefined) throw new Error('NPC presets require the system prompt service')
  const lines = [
    'NPC: ' + profile.name,
    ...profile.game ? ['Game: ' + profile.game] : [],
    'Objective: ' + profile.objective,
    ...profile.language ? ['Use this language when communicating: ' + profile.language] : [],
    ...profile.persona ? ['Persona: ' + profile.persona] : [],
  ]
  prompt.section({
    name: 'npc:persona',
    order: prompt.getSectionOrder('DEPLOYMENT_PERSONA_SUFFIX'),
    text: lines.join('\n'),
    interpolate: false,
  })
  if (profile.tools !== undefined) {
    const tools = ctx.get('tools')
    if (tools === undefined) throw new Error('NPC tool restrictions require a tool registry')
    const registered = new Set(tools.definitions().map(tool => tool.name))
    tools.restrict({ allow: profile.tools.filter(name => registered.has(name)) })
  }
}
