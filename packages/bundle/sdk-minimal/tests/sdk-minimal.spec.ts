/** The standalone SDK-minimal bundle's complete declared Kernel tree. */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { compareCodeUnits } from '@game-agent/kit'
import { parseEntryYaml } from '@game-agent/kernel-include'

function packageName(specifier: string): string {
  return specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]!
}

describe('game-agent-sdk-minimal bundle', () => {
  it('declares one standalone allowlisted tree with every row dependency', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
      gameAgent?: { bundle?: { patch?: string } }
    }
    expect(manifest.gameAgent?.bundle?.patch).toBe('./game-agent.patch.yml')
    const patches = parseEntryYaml(readFileSync(resolve(root, manifest.gameAgent!.bundle!.patch!), 'utf8')) as Array<{ insert?: Array<{ id?: string; inject?: string[]; name?: string; config?: Record<string, unknown>; disabled?: unknown }> }>
    expect(patches).toHaveLength(1)
    const rows = patches[0]?.insert ?? []
    expect(rows.map(row => [row.id, row.name])).toEqual([
      ['sdk-app-startup', '@game-agent/sdk-app'],
      ['sdk-jsonrpc-server', '@game-agent/sdk-jsonrpc-server'],
      ['llm-api-extensions', '@game-agent/llm-api-extensions'],
      ['messages-auth', '@game-agent/messages-auth'],
      ['llm-messages', '@game-agent/llm-messages-api-key'],
      ['sandbox', '@game-agent/sandbox-local'],
      ['filesystem', '@game-agent/fs-local'],
      ['attachment-local', '@game-agent/attachment-local'],
      ['tool-fs', '@game-agent/tool-fs'],
      ['working-directory', '@game-agent/working-directory'],
      ['session-projection', '@game-agent/session-projection'],
      ['token-meter', '@game-agent/token-meter'],
      ['compaction-basic', '@game-agent/compaction-basic'],
      ['image-offload', '@game-agent/compaction-image-offload'],
      ['sandbox-policy', '@game-agent/sandbox-policy'],
      ['subprocess', '@game-agent/subprocess-local'],
      ['pty', '@game-agent/terminal'],
      ['terminal-bash', '@game-agent/terminal-bash'],
      ['terminal-pwsh', '@game-agent/terminal-bash'],
      ['timer', '@game-agent/kernel-timer'],
      ['llm', '@game-agent/llm'],
      ['session', '@game-agent/session'],
      ['session-title', '@game-agent/session-title'],
      ['system-prompt', '@game-agent/system-prompt'],
      ['tools', '@game-agent/tools'],
      ['tool-executor-native', '@game-agent/tool-executor-native'],
      ['mcp-resources', '@game-agent/mcp-resources'],
      ['agent', '@game-agent/agent'],
      ['llm-retry', '@game-agent/llm-retry'],
      ['jobs', '@game-agent/jobs-local'],
      ['agent-loop', '@game-agent/agent-loop'],
      ['persistent-bash', '@game-agent/tool-bash-persistent'],
      ['persistent-pwsh', '@game-agent/tool-pwsh-persistent'],
      ['sessions', '@game-agent/session-persistence-jsonl'],
      ['session-checkpoint-policy', '@game-agent/session-checkpoint-policy'],
    ])
    expect(rows.find(row => row.id === 'sdk-app-startup')?.config).toEqual({ profile: 'sdk-minimal' })
    expect(rows.find(row => row.id === 'sdk-jsonrpc-server')).toMatchObject({
      inject: ['sdkAppStartup', 'loader'],
      config: { maxTokensAsSuccess: false },
    })
    expect(rows.find(row => row.id === 'llm-messages')?.config).toEqual({
      apiKeyEnv: 'MODEL_API_KEY',
      defaultContextWindow: { __jsExpr: 'Number(process.env.GAME_AGENT_CONTEXT_WINDOW ?? 1000000)' },
      streamIdleTimeoutMs: 172800000,
    })
    expect(rows.find(row => row.id === 'system-prompt')?.config).toEqual({
      includeRuntimeIdentity: false,
      includeRuntimeContext: false,
      personaPrefix: { __jsExpr: "process.env.GAME_AGENT_SYSTEM_PROMPT ?? 'You are a helpful software engineer assistant.'" },
    })
    expect(rows.find(row => row.id === 'agent-loop')?.config).toEqual({ agents: [] })
    expect(rows.find(row => row.id === 'tool-fs')?.config).toEqual({ read: false, readImage: true, write: false, edit: false })
    expect(rows.find(row => row.id === 'compaction-basic')?.config).toBeUndefined()
    expect(rows.find(row => row.id === 'terminal-bash')).toMatchObject({
      disabled: { __jsExpr: "process.platform === 'win32'" },
    })
    expect(rows.find(row => row.id === 'terminal-pwsh')).toMatchObject({
      disabled: { __jsExpr: "process.platform !== 'win32'" },
      config: { shellDialect: 'pwsh', timeoutMs: 300000 },
    })
    expect(Object.keys(manifest.dependencies ?? {}).sort(compareCodeUnits)).toEqual(
      [...new Set(rows.map(row => row.name).filter((name): name is string => name !== undefined).map(packageName))].sort(compareCodeUnits),
    )
  })
})
