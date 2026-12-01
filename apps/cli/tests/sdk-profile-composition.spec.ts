/**
 * Responsibilities: Verify that the shipped SDK profile templates compose without dangling patches: every row a
 * bundle layer patches exists in the layers below it, and the JSON-RPC server waits for the SDK startup service.
 * Contracts: Bundle patches are read from the packages in this repository through the same parser as profile boot
 * and composed with `composeEntries`, whose warnings report patches that address no row.
 * Constraints: Covers the `sdk`, `sdk-minimal`, and `host` templates of `PROFILE_TEMPLATES`; nothing boots.
 */

import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { composeEntries, loadOverlayPatches, PROFILE_TEMPLATES } from '@game-agent/app-boot'
import type { PatchOptions } from '@game-agent/kernel-include'

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

/** Load the patch of one shipped bundle package through the same parser as profile boot. */
function bundleLayer(packageName: string): PatchOptions[] {
  const name = packageName.replace(/^@game-agent\//, '')
  return loadOverlayPatches('sdk-profile test', join(REPOSITORY_ROOT, 'packages', 'bundle', name, 'game-agent.patch.yml'))
}

/** Compose the bundle layers of one shipped template, collecting composition warnings. */
function composeTemplate(profile: string, extra: PatchOptions[][] = []): { rows: ReturnType<typeof composeEntries>; warnings: string[] } {
  const template = PROFILE_TEMPLATES[profile]
  if (template === undefined) throw new Error(`no shipped template named ${profile}`)
  const warnings: string[] = []
  const rows = composeEntries([...template.bundles.map(bundleLayer), ...extra], message => warnings.push(message))
  return { rows, warnings }
}

describe('shipped SDK profile composition', () => {
  it.each(['sdk', 'sdk-minimal'])('composes the %s template without patches that address missing rows', (profile) => {
    const { rows, warnings } = composeTemplate(profile)
    expect(warnings).toEqual([])
    expect(rows.find(row => row.id === 'sdk-app-startup')).toMatchObject({ name: '@game-agent/sdk-app', config: { profile } })
    expect(rows.find(row => row.id === 'sdk-jsonrpc-server')).toMatchObject({
      name: '@game-agent/sdk-jsonrpc-server',
      inject: ['sdkAppStartup', 'loader'],
    })
  })

  it('composes the host template without patches that address missing rows', () => {
    const { rows, warnings } = composeTemplate('host')
    expect(warnings).toEqual([])
    expect(rows.find(row => row.id === 'webserver')).toMatchObject({ name: '@game-agent/host-webserver', inject: ['hostStartup'] })
    expect(rows.find(row => row.id === 'session-controller')?.name).toBe('@game-agent/api-session-controller')
    expect(rows.some(row => row.name === '@game-agent/api-terminal-controller')).toBe(false)
  })

  it('reports a patch that addresses a row no layer inserts', () => {
    const { warnings } = composeTemplate('sdk', [[{ id: 'no-such-row', disabled: true }]])
    expect(warnings).toEqual(['patch: entry "no-such-row" not found'])
  })

  it('layers the SDK application over the base bundle with module reloading off', () => {
    const { rows } = composeTemplate('sdk')
    expect(PROFILE_TEMPLATES.sdk?.bundles).toEqual(['@game-agent/base', '@game-agent/sdk-app'])
    expect(rows.find(row => row.id === 'hmr')).toMatchObject({ disabled: true })
    expect(rows.find(row => row.id === 'typert-loader')?.disabled).toBeUndefined()
  })

  it('applies the source-launch patch of the SDK client to an existing base row', () => {
    const source = loadOverlayPatches('sdk-profile test', fileURLToPath(new URL('../src/sdk-source.game-agent.patch.yml', import.meta.url)))
    const { rows, warnings } = composeTemplate('sdk', [source])
    expect(warnings).toEqual([])
    expect(rows.find(row => row.id === 'typert-loader')).toMatchObject({ disabled: true })
  })
})
