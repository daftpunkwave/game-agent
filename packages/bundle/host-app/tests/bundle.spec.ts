/** The host bundle's declared profile patch, alone and composed over the base bundle. */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseEntryYaml } from '@game-agent/kernel-include'

interface Row {
  id?: string
  name?: string
  inject?: string[]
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

describe('game-agent host-app bundle', () => {
  it('declares its patch and every inserted row package', () => {
    expect(manifest.gameAgent?.bundle?.patch).toBe('./game-agent.patch.yml')
    const rowPackages = new Set(rows.map(row => row.name).filter((name): name is string => name !== undefined).map(packageName))
    rowPackages.delete(manifest.name)
    expect([...rowPackages].filter(name => manifest.dependencies?.[name] === undefined)).toEqual([])
  })

  it('mounts the remote host rows and gates the listener and runtime on the parsed invocation', () => {
    expect(rows.map(row => row.id)).toEqual([
      'host-startup', 'webserver', 'connection', 'authentication-token', 'file-upload', 'remotes',
      'session-controller', 'workspace', 'workspace-controller', 'job-controller', 'workspace-files',
      'schedule', 'tool-schedule', 'time-context', 'host-runtime',
    ])
    expect(rows.find(row => row.id === 'host-startup')).toMatchObject({ name: '@game-agent/host-app/startup', config: { profile: 'host' } })
    for (const id of ['webserver', 'connection', 'host-runtime']) {
      expect(rows.find(row => row.id === id)?.inject).toEqual(['hostStartup'])
    }
    expect(rows.find(row => row.id === 'host-runtime')).toMatchObject({ name: '@game-agent/host-app', config: { accessFileName: 'host', printUrl: true } })
  })

  it('serves no browser front end and no remote shell', () => {
    const names = rows.map(row => row.name ?? '')
    expect(names.filter(name => name.includes('frontend') || name.includes('client-ui') || name.includes('client-modules'))).toEqual([])
    expect(names).not.toContain('@game-agent/api-terminal-controller')
  })
})
