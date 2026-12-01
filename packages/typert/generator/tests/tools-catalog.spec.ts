import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@game-agent/kernel'
import TypertRegistry from '@game-agent/typert-registry'
import type { TypertContribution } from '@game-agent/typert-registry/types'
import { compareCodeUnits } from '@game-agent/kit'
import { WorkspaceAnalyzer } from '../src/analyzer.ts'
import { FaceModelEmitter } from '../src/emitter.ts'

const workspaceRoot = resolve(import.meta.dirname, '../../../..')
const temporaryRoots: string[] = []

/** Events the tools service and the programmatic tool-calling executor declare on the kernel `Events` interface. */
const TOOL_EVENTS = [
  { name: 'tools/change', mode: 'emit' },
  { name: 'tools/execute', mode: 'waterfall' },
  { name: 'tools/post-execute', mode: 'waterfall' },
  { name: 'tools/pre-execute', mode: 'waterfall' },
  { name: 'tools/ptc-dispatch-log', mode: 'waterfall' },
  { name: 'tools/result', mode: 'emit' },
]

afterEach(() => {
  for (const root of temporaryRoots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('model-driven tool package generation', () => {
  it('round-trips the complete service and event structure through the runtime registry', { timeout: 120_000 }, async ({ onTestFinished }) => {
    const workspace = new WorkspaceAnalyzer({
      root: workspaceRoot,
      hostConfig: 'tsconfig.host.json',
      faces: ['host'],
      packages: ['@game-agent/tools', '@game-agent/tool-executor-ptc'],
    }).analyze()
    const host = workspace.faces.find(candidate => candidate.face === 'host')
    if (host === undefined) throw new Error('game-agent-tools has no analyzed host face')
    const root = mkdtempSync(join(import.meta.dirname, '.generated-tools-'))
    temporaryRoots.push(root)
    const ctx = new Context()
    onTestFinished(() => ctx.fiber.dispose())
    await ctx.plugin(TypertRegistry)
    const registry = ctx.typert
    const emitted = new Map<string, TypertContribution>()
    for (const name of ['tools', 'tool-executor-ptc']) {
      const artifact = new FaceModelEmitter(host).emit(`@game-agent/${name}`)
      const modulePath = join(root, `${name}.mjs`)
      writeFileSync(modulePath, artifact.js)
      const generated = await import(pathToFileURL(modulePath).href) as { TYPERT: TypertContribution }
      emitted.set(name, generated.TYPERT)
      registry.register(generated.TYPERT)
    }
    const record = ctx.typert.getPackage('@game-agent/tools', 'host')
    const executor = ctx.typert.getPackage('@game-agent/tool-executor-ptc', 'host')
    expect(executor?.model.events.map(event => event.name)).toEqual(['tools/ptc-dispatch-log'])
    const service = record?.model.services.find(candidate => candidate.key === 'tools')
    expect(service).toBeDefined()
    // The registry serves the same service and event structure the emitted module carries.
    expect(service).toEqual(emitted.get('tools')?.model.services.find(candidate => candidate.key === 'tools'))
    const methods = service?.members
      .filter(member => member.kind === 'method' && !member.name.startsWith('['))
      .map(member => member.name) ?? []
    expect(methods).toEqual(expect.arrayContaining(['register', 'get', 'resolve', 'restrict']))
    for (const member of service?.members.filter(candidate => candidate.kind === 'method') ?? []) {
      expect(member.signature, member.name).toMatch(/\S/)
    }

    const events = [...record?.model.events ?? [], ...executor?.model.events ?? []]
      .filter(event => event.name.startsWith('tools/'))
      .sort((a, b) => compareCodeUnits(a.name, b.name))
    expect(events.map(event => ({ name: event.name, mode: event.mode }))).toEqual(TOOL_EVENTS)
    for (const event of events) {
      expect(event.signature, event.name).toContain('(')
      expect(event.summary, event.name).toMatch(/\S/)
    }
    const definition = service?.types.find(type => type.name === 'ToolDefinition')
    expect(definition?.declaration).toMatch(/\binterface ToolDefinition\b/)

    await ctx.fiber.dispose()
    expect(registry.getPackage('@game-agent/tools', 'host')).toBeUndefined()
    expect(registry.getPackage('@game-agent/tool-executor-ptc', 'host')).toBeUndefined()
  })
})
