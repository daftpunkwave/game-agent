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

  it('bounds approval and blocking question waits, restating the base approval policy the patch replaces', () => {
    const approval = patches.find(patch => patch.id === 'approval')
    const questions = patches.find(patch => patch.id === 'user-questions')
    expect(new Set(Object.keys(approval?.config ?? {}))).toEqual(new Set(['policy', 'timeoutMs']))
    expect(new Set(Object.keys(questions?.config ?? {}))).toEqual(new Set(['onTimeout', 'timeoutMs']))
    const basePatch = readFileSync(resolve(root, '../base/game-agent.patch.yml'), 'utf8')
    const baseApproval = (parseEntryYaml(basePatch) as Array<{ insert?: Row[] }>)
      .flatMap(patch => patch.insert ?? []).find(row => row.id === 'approval')
    expect(baseApproval?.config?.['policy']).toEqual({ __jsExpr: expect.stringContaining('GAME_AGENT_PERMISSION_MODE') })
    expect(approval?.config?.['policy']).toEqual(baseApproval?.config?.['policy'])
  })

  it.each([
    ['approval', 'GAME_AGENT_APPROVAL_TIMEOUT_MS', 300_000],
    ['user-questions', 'GAME_AGENT_QUESTION_TIMEOUT_MS', 120_000],
  ] as const)('reads the %s deadline from %s: exactly 0 disables it, and a malformed value is not mistaken for 0', (id, variable, fallback) => {
    const expression = (patches.find(patch => patch.id === id)?.config?.['timeoutMs'] as { __jsExpr: string }).__jsExpr
    const evaluate = (value: string | undefined): unknown => new Function('process', `return (${expression})`)({ env: value === undefined ? {} : { [variable]: value } })
    expect(evaluate(undefined)).toBe(fallback)
    expect(evaluate('45000')).toBe(45_000)
    expect(evaluate('0')).toBeUndefined()
    expect(evaluate(' 0 ')).toBeUndefined()
    // NaN reaches the service's Config check, which rejects it instead of running without a deadline.
    expect(evaluate('5m')).toBeNaN()
    expect(evaluate('')).toBe(0)
  })

  it('serves no browser front end and no remote shell', () => {
    const names = rows.map(row => row.name ?? '')
    expect(names.filter(name => name.includes('frontend') || name.includes('client-ui') || name.includes('client-modules'))).toEqual([])
    expect(names).not.toContain('@game-agent/api-terminal-controller')
  })
})
