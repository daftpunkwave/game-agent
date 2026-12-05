/** The web-app bundle's declared profile patch, alone and against the layers it is applied over. */

import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseEntryYaml } from '@game-agent/kernel-include'
import { PROFILE_TEMPLATES } from '@game-agent/app-boot'

interface Row {
  id?: string
  name?: string
  inject?: string[]
  disabled?: boolean
  config?: Record<string, unknown>
}

const root = fileURLToPath(new URL('..', import.meta.url))
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
  name: string
  dependencies?: Record<string, string>
  gameAgent?: { bundle?: { patch?: string } }
}
const patches = parseEntryYaml(readFileSync(resolve(root, './game-agent.patch.yml'), 'utf8')) as Array<Row & { insert?: Row[] }>
const rows = patches.flatMap(patch => patch.insert ?? [])

function packageName(specifier: string): string {
  return specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]!
}

/** Packages that declare a browser half, read from their manifests. */
function declaresWebClient(name: string): boolean {
  const path = createRequire(import.meta.url).resolve(`${name}/package.json`)
  const client = (JSON.parse(readFileSync(path, 'utf8')) as { gameAgent?: { client?: { platform?: string } } }).gameAgent?.client
  return client?.platform === 'web'
}

describe('game-agent web-app bundle', () => {
  it('is applied over the host bundle by the web profile template', () => {
    expect(PROFILE_TEMPLATES['web']?.bundles).toEqual(['@game-agent/base', '@game-agent/host-app', '@game-agent/web-app'])
  })

  it('declares its patch and every inserted row package', () => {
    expect(manifest.gameAgent?.bundle?.patch).toBe('./game-agent.patch.yml')
    const rowPackages = new Set(rows.map(row => row.name).filter((name): name is string => name !== undefined).map(packageName))
    rowPackages.delete(manifest.name)
    expect([...rowPackages].filter(name => manifest.dependencies?.[name] === undefined)).toEqual([])
  })

  it('replaces the host command line with its own and names the access file after the profile', () => {
    expect(patches.find(patch => patch.id === 'host-startup')).toEqual({ id: 'host-startup', disabled: true })
    const runtime = patches.find(patch => patch.id === 'host-runtime')
    expect(runtime?.inject).toEqual(['hostStartup'])
    expect(runtime?.config).toMatchObject({ accessFileName: 'web', printUrl: true })
    expect(patches.find(patch => patch.id === 'authentication-token')).toEqual({ id: 'authentication-token', config: { label: 'game-agent web' } })
    expect(rows.find(row => row.id === 'web-startup')).toMatchObject({ name: '@game-agent/web-app/startup', config: { profile: 'web' } })
    expect(rows.find(row => row.id === 'web-runtime')).toMatchObject({ name: '@game-agent/web-app', inject: ['webStartup'] })
  })

  it('starts with operator-configured models and no recommendation service or browser contribution', () => {
    expect(patches.find(patch => patch.id === 'llm-messages')?.config).toEqual({ allowUnconfigured: true, models: [] })
    expect(rows.find(row => row.id === 'ui-settings-models')?.config).toEqual({ credentialOnboarding: false })
    expect(rows.map(row => row.name)).not.toContain('@game-agent/action-cards')
    expect(rows.map(row => row.name)).not.toContain('@game-agent/client-ui-action-cards')
    expect(manifest.dependencies?.['@game-agent/action-cards']).toBeUndefined()
    expect(manifest.dependencies?.['@game-agent/client-ui-action-cards']).toBeUndefined()
  })

  it('mounts file-delivery guidance together with the present tool', () => {
    expect(rows.find(row => row.id === 'deliverable-file-references')).toMatchObject({ name: '@game-agent/deliverable-file-references' })
    expect(rows.find(row => row.id === 'present')).toMatchObject({ name: '@game-agent/tool-present' })
    expect(manifest.dependencies?.['@game-agent/tool-present']).toBe('workspace:*')
  })

  it('mounts only browser plugins besides its Host service rows, each declaring a web client', () => {
    // These profile-specific rows execute on the Host. The remaining rows must declare a browser client.
    const hostRows = new Set([
      'web-startup', 'web-runtime', 'client-hmr', 'settings-controller', 'mcp-manager', 'message-feedback',
      'deliverable-file-references', 'present', 'workspace-changes', 'terminal-controller',
      'llm-compatible-providers', 'agent-presets', 'agent-preset-standard', 'agent-preset-ptc',
    ])
    const plugins = rows.filter(row => !hostRows.has(row.id ?? ''))
    expect(plugins.length).toBeGreaterThan(20)
    expect(plugins.map(row => row.name).filter(name => name === undefined || !declaresWebClient(name))).toEqual([])
    expect(new Set(rows.map(row => row.id)).size).toBe(rows.length)
  })
})
