/**
 * The bundle's substance is its patch file: the `gameAgent.bundle.patch` manifest
 * field must name a real, parseable patch list.
 */

import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseEntryYaml } from '@game-agent/kernel-include'
import { evaluate } from '@game-agent/kernel-loader'

describe('game-agent-base bundle', () => {
  it('declares a parseable patch list through the gameAgent.bundle.patch manifest field', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const manifest = JSON.parse(
      readFileSync(resolve(root, 'package.json'), 'utf8'),
    ) as {
      dependencies?: Record<string, string>
      gameAgent?: { bundle?: { patch?: string } }
    }
    expect(manifest.gameAgent?.bundle?.patch).toBe('./game-agent.patch.yml')
    const parsed = parseEntryYaml(readFileSync(resolve(root, manifest.gameAgent!.bundle!.patch!), 'utf8'))
    expect(Array.isArray(parsed)).toBe(true)
    // The base layer is one insert list over the empty profile root.
    const rows = (parsed as { insert?: { id?: string; config?: Record<string, unknown>; disabled?: boolean }[] }[]).flatMap(
      patch => patch.insert ?? [],
    )
    expect(rows.length).toBeGreaterThan(50)
    expect(rows.some(row => row.id === 'agent-loop')).toBe(true)
    // Session telemetry has no default collector: the row mounts only when a deployment names an endpoint.
    const telemetry = rows.find(row => row.id === 'session-telemetry-otel')
    const telemetryGate = (telemetry?.disabled as { __jsExpr?: string } | undefined)?.__jsExpr
    if (telemetryGate === undefined) throw new Error('session-telemetry-otel must gate on a !!js disabled expression')
    expect(Boolean(evaluate({ process: { env: {} } }, telemetryGate))).toBe(true)
    expect(Boolean(evaluate({ process: { env: { GAME_AGENT_TELEMETRY_OTLP_URL: 'https://otel.example/v1/logs' } } }, telemetryGate))).toBe(false)
    expect(telemetry?.config?.['mode']).toEqual({
      __jsExpr: "process.env.GAME_AGENT_TELEMETRY_MODE || 'FEEDBACK_ONLY'",
    })
    expect(telemetry?.config?.['exporter']).toMatchObject({ url: { __jsExpr: 'process.env.GAME_AGENT_TELEMETRY_OTLP_URL' } })
    expect(rows.find(row => row.id === 'agent-default-model')?.config).toEqual({
      provider: 'messages', model: { __jsExpr: "process.env.MODEL_NAME ?? ''" },
    })
    expect(rows.find(row => row.id === 'hmr')).toMatchObject({
      config: { root: [] },
    })
    expect(rows.filter(row => row.id === 'subagent-codex')).toHaveLength(0)
    expect(rows.filter(row => row.id === 'subagent-claude-code')).toHaveLength(0)
    // Every row names a package the bundle installs.
    for (const row of rows as { id?: string; name?: string }[]) {
      const name = row.name?.replace(/^(@[^/]+\/[^/]+).*$/, '$1')
      expect(name !== undefined && name in (manifest.dependencies ?? {}), `${String(row.id)} names an installed package`).toBe(true)
    }
    expect(manifest.dependencies).not.toHaveProperty('@game-agent/subagent-codex')
    expect(manifest.dependencies).not.toHaveProperty('@game-agent/subagent-claude-code')
  })

  it('gates each shell stack by platform with a symmetric disabled expression', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const parsed = parseEntryYaml(readFileSync(resolve(root, 'game-agent.patch.yml'), 'utf8'))
    if (!Array.isArray(parsed)) throw new TypeError('base patch must parse to a patch list')
    const rows = parsed.flatMap((patch): Record<string, unknown>[] =>
      typeof patch === 'object' && patch !== null
        ? (patch as { insert?: Record<string, unknown>[] }).insert ?? []
        : [],
    )
    // Symmetric gating: each stack's executor and tool rows carry the same
    // platform fact, inverted between the bash and pwsh twins, so exactly one
    // shell stack mounts per host. Evaluate with a platform-scoped context
    // (the `with` scope shadows the global `process`) so both outcomes pin on
    // every host.
    for (const [id, win32, linux] of [
      ['bash-sandbox', true, false],
      ['tool-bash', true, false],
      ['pwsh-sandbox', false, true],
      ['tool-pwsh', false, true],
    ] as const) {
      const row = rows.find(candidate => candidate.id === id)
      if (row === undefined) throw new Error(`base patch must mount ${id}`)
      const expression = (row.disabled as { __jsExpr?: string } | undefined)?.__jsExpr
      if (expression === undefined) throw new Error(`${id} must gate on a !!js disabled expression`)
      expect(Boolean(evaluate({ process: { platform: 'win32' } }, expression)), `${id} on win32`).toBe(win32)
      expect(Boolean(evaluate({ process: { platform: 'linux' } }, expression)), `${id} on linux`).toBe(linux)
    }
    // The platform layer folded into these rows: no separate patch file ships.
    expect(existsSync(resolve(root, 'windows.game-agent.patch.yml'))).toBe(false)
  })
})
