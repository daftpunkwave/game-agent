/** The SDK app bundle's declared profile patch. */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseEntryYaml } from '@game-agent/kernel-include'

function packageName(specifier: string): string {
  return specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]!
}

describe('game-agent-sdk-app bundle', () => {
  it('keeps JSON-RPC dependencies stable until restart and declares every inserted row package', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
      name: string
      dependencies?: Record<string, string>
      gameAgent?: { bundle?: { patch?: string } }
    }
    expect(manifest.gameAgent?.bundle?.patch).toBe('./game-agent.patch.yml')
    expect(manifest.dependencies).toHaveProperty('@game-agent/sdk-jsonrpc-server')
    const patches = parseEntryYaml(readFileSync(resolve(root, manifest.gameAgent!.bundle!.patch!), 'utf8')) as Array<{ id?: string; disabled?: boolean; insert?: Array<{ id?: string; inject?: string[]; name?: string }> }>
    expect(patches.find(patch => patch.id === 'hmr')).toMatchObject({ disabled: true })
    expect(patches.find(patch => patch.id === 'system-prompt')).toMatchObject({
      config: { personaPrefix: 'You are a coding agent powered by the {{model}} model.' },
    })
    const rows = patches.flatMap(patch => patch.insert ?? [])
    expect(rows.find(row => row.id === 'sdk-app-startup')?.name).toBe('@game-agent/sdk-app')
    expect(rows.find(row => row.id === 'sdk-jsonrpc-server')?.inject).toEqual(['sdkAppStartup', 'loader'])
    const rowPackages = new Set(rows.map(row => row.name).filter((name): name is string => name !== undefined).map(packageName))
    rowPackages.delete(manifest.name)
    expect([...rowPackages].filter(name => manifest.dependencies?.[name] === undefined)).toEqual([])
  })
})
