/**
 * Responsibilities: Verify CLI recovery isolation, writer lifetime and runtime policy admission.
 * Contracts: Use actual temporary files and interrupt startup at the host boundary before MCP connects.
 * Constraints: Local, deterministic configuration only. No credentials or live server required.
 */
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GoalBoard, RUNTIME_FORMAT, type CheckpointStore, type RuntimeCheckpoint } from '@game-agent/agent-runtime'
import { GameAgentHost } from '@game-agent/app'
import { emptyFleet } from '@game-agent/fleet'
import { withRunCheckpoint } from '../src/checkpoint.ts'
import { parseRunConfig, runCommand } from '../src/commands/run.ts'

const endpoint = 'http://127.0.0.1:18080/game/a'
const base = { agentId: 'a', game: { url: endpoint, snapshotTool: 'state' }, visibility: 'visibility.json', tree: 'tree.json' }
const field = { view: 'map', field: 'target', ttlMs: 200, rememberMs: 1_000, invalidateOn: ['moved'] }
const goal = { id: 'scout', owner: 'a', title: 'Survey the area', horizon: 'short', steps: [{ action: 'look', args: {} }] } as const
const policies = {
  retainedTurns: 12,
  world: { fields: [field], historyLimit: 10 },
  profile: { risk: 'balanced', language: 'en', messagesPerDay: 5, goals: { explore: 0.8 } },
  messageActions: ['chat', 'mail'],
  decisionBudget: { dailyCalls: 8, maxConcurrent: 1, dailyTokens: 500, minIntervalMs: 100, path: 'root/0',
    pricing: { inputPerMillion: 2, outputPerMillion: 5, dailyCost: 1.5 } },
  quota: {
    dailyTotal: 20, dailyPerAction: { chat: 4 }, dailyGroups: [{ actions: ['chat', 'invite'], limit: 6 }],
    spending: { currency: 'coin', dailyLimit: 4, totalLimit: 20 },
  },
}
const state: RuntimeCheckpoint = {
  format: RUNTIME_FORMAT, agentId: 'a', transport: 'mcp', visibility: '{}',
  ledger: { entries: [], recordedCount: 2 }, inbox: { lastCursor: 1, dropped: 0, entries: [], recentIds: ['e1'] },
  events: { cursor: { page: 8 }, gap: true }, quota: { dayOffsetMinutes: 0, agents: [] }, actions: [], memory: [],
  decisions: { day: 1, calls: 2, tokens: 100, cost: 0.1 },
  goals: [{ definition: goal, progress: { completed: 1, lastIntent: 'intent-1' } }],
  social: { actors: [{ actorRef: 'player-8', name: 'Robin', sourceEventId: 'e1', lastSeenAt: 42 }], reports: [] },
}

describe('runtime policy options', () => {
  it('keeps unmanaged configs compatible and accepts a fleet-managed tree', () => {
    expect(parseRunConfig(base)).toEqual(base)
    const { tree: _tree, ...managed } = base
    const fleet = { file: 'fleet.json', account: 'player-8', pollMs: 100 }
    expect(parseRunConfig({ ...managed, fleet }).fleet).toEqual(fleet)
    expect(parseRunConfig({ ...managed, fleet, messageActions: ['mail'] }).messageActions).toEqual(['mail'])
    expect(() => parseRunConfig(managed)).toThrow('tree')
  })

  it.each([
    { checkpoint: ' ' },
    { retainedTurns: 0 },
    { retainedTurns: 1.5 },
    { members: [{ agentId: 'b', role: 'member' }] },
    { goals: [{ ...goal, dependsOn: ['signal'] }, { ...goal, id: 'signal', owner: 'b' }],
      members: [{ agentId: 'a', role: 'member' }, { agentId: 'b', role: 'member' }] },
    { world: { historyLimit: -1 } },
    { world: { fields: [field, field] } },
    { world: { fields: [{ ...field, ttlMs: 0 }] } },
    { world: { fields: [{ ...field, invalidateOn: [4] }] } },
    { decisionBudget: { maxConcurrent: -1 } },
    { decisionBudget: { dailyCalls: 0.5 } },
    { decisionBudget: { path: 'other/0' } },
    { decisionBudget: { pricing: { dailyCost: 2 } } },
    { decisionBudget: { dailyCall: 2 } },
    { profile: { ...policies.profile, messagesPerDay: -2 } },
    { profile: { ...policies.profile, goals: { explore: 'high' } } },
    { messageActions: 'chat' },
    { messageActions: [] },
    { messageActions: ['chat', 'chat'] },
    { messageActions: ['mail', 1] },
    { messageActions: ['  '] },
    { quota: { dailyTotal: '1' } },
    { quota: { dailyPerAction: [1] } },
    { quota: { dailyPerAction: { mail: -1 } } },
    { quota: { dayOffsetMinutes: '0' } },
    { quota: { dailyGroup: [] } },
    { quota: { dailyGroups: {} } },
    { quota: { dailyGroups: [null] } },
    { quota: { dailyGroups: [{ actions: ['mail', 'mail'], limit: 1 }] } },
    { quota: { dailyGroups: [{ actions: ['mail'], limit: 0.5 }] } },
    { quota: { dailyGroups: [{ actions: ['mail'], limit: 1, enabled: false }] } },
    { quota: { spending: { currency: 'coin', dailyLimit: 1, totalLimit: -1 } } },
    { fleet: { file: 'fleet.json', account: 'a', pollMs: 99 } },
    { fleet: { file: 'fleet.json', account: 'a', pollMs: 60_001 } },
    { fleet: { file: 'fleet.json' } },
  ])('rejects invalid settings %j', invalid => {
    expect(() => parseRunConfig({ ...base, ...invalid })).toThrow(Object.keys(invalid)[0])
  })
})

describe('run checkpoint files', () => {
  let dir: string
  let path: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'game-agent-run-'))
    path = join(dir, 'agent.json')
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await rm(dir, { recursive: true, force: true })
  })

  it('reopens the committed file without persisting connection details and rejects a different binding', async () => {
    const record = { ...state, headers: { authorization: 'test-value' } }
    await withRunCheckpoint(path, 'a', endpoint + '?key=test-value', async store => {
      expect(await store.load('a')).toBeUndefined()
      await store.save('a', record)
      await expect(store.save('a', { ...state, agentId: 'b' })).rejects.toThrow('identity')
      await expect(store.load('b')).rejects.toThrow('mismatched')
    }, 'account-1')
    const content = await readFile(path, 'utf8')
    expect(content).not.toMatch(/test-value|authorization|127\.0\.0\.1|headers/)
    expect(await withRunCheckpoint(path, 'a', endpoint + '?key=rotated', store => store.load('a'), 'account-1')).toEqual(state)
    for (const [id, url, account] of [['b', endpoint, 'account-1'], ['a', endpoint + '/other', 'account-1'], ['a', endpoint, 'account-2']] as const) {
      await expect(withRunCheckpoint(path, id, url, async store => store.save('a', state), account)).rejects.toThrow('different agent or game')
    }
    expect(await readFile(path, 'utf8')).toBe(content)
    expect(await readdir(dir)).toEqual(['agent.json'])
  })

  it('refuses concurrent and expired writers and takes over a dead process lock', async () => {
    const child = spawnSync(process.execPath, ['-e', ''])
    expect(child.status).toBe(0)
    await writeFile(path + '.lock', child.pid + '\n')
    const stale = await withRunCheckpoint(path, 'a', endpoint, async store => {
      await store.save('a', state)
      await expect(withRunCheckpoint(path, 'a', endpoint, writer => writer.save('a', state))).rejects.toMatchObject({ code: 'FILE_LOCK_TIMEOUT' })
      return store
    })
    await expect(stale.save('a', state)).rejects.toThrow('Inactive')
    const newer = { ...state, events: { cursor: 9, gap: false } }
    await withRunCheckpoint(path, 'a', endpoint, store => store.save('a', newer))
    expect(await withRunCheckpoint(path, 'a', endpoint, store => store.load('a'))).toEqual(newer)
  })

  it('protects the replacement checkpoint and lock when a previous writer resumes in the same process', async () => {
    const ready = Promise.withResolvers<CheckpointStore>()
    const finish = Promise.withResolvers<void>()
    const first = withRunCheckpoint(path, 'a', endpoint, async writer => {
      ready.resolve(writer)
      await finish.promise
    })
    const newer = { ...state, events: { cursor: 9, gap: false } }
    try {
      const stale = await ready.promise
      await rm(path + '.lock')
      await withRunCheckpoint(path, 'a', endpoint, async writer => {
        await writer.save('a', newer)
        await expect(stale.load('a')).rejects.toThrow('ownership lost')
        await expect(stale.save('a', state)).rejects.toThrow('ownership lost')
        finish.resolve()
        await first
        await expect(withRunCheckpoint(path, 'a', endpoint, store => store.load('a'))).rejects.toMatchObject({ code: 'FILE_LOCK_TIMEOUT' })
      })
    } finally {
      finish.resolve()
      await first
    }
    expect(await withRunCheckpoint(path, 'a', endpoint, store => store.load('a'))).toEqual(newer)
    expect(await readdir(dir)).toEqual(['agent.json'])
  })

  it.each(['{bad', '{"format":"v0"}'])('preserves an unreadable checkpoint (%s)', async content => {
    await writeFile(path, content)
    await expect(withRunCheckpoint(path, 'a', endpoint, store => store.save('a', state))).rejects.toThrow(/JSON|format/)
    expect(await readFile(path, 'utf8')).toBe(content)
    expect(await readdir(dir)).toEqual(['agent.json'])
  })

  it('passes policies to the host, resolves relative paths and releases the writer on startup failure', async () => {
    const checkpoint = 'private/a.json'
    await writeFile(path, JSON.stringify({ ...base, ...policies, goals: [goal], checkpoint }))
    await writeFile(join(dir, base.tree), JSON.stringify({
      format: 'game-agent.tree/v1', id: 'test', version: 1, root: { type: 'action', action: 'look', args: {} },
    }))
    await writeFile(join(dir, base.visibility), JSON.stringify({ views: {}, events: {}, budget: { maxStringLength: 10, maxArrayItems: 2, maxFieldsPerView: 2 } }))
    let writer: CheckpointStore | undefined
    const spawn = vi.spyOn(GameAgentHost.prototype, 'spawn').mockImplementation(async options => {
      writer = options.checkpoint
      await writer?.save(options.agentId, state)
      throw new Error('startup failure')
    })
    await expect(runCommand(['--config', path], { line: vi.fn(), json: vi.fn() })).rejects.toThrow('startup failure')
    expect(spawn).toHaveBeenCalledWith(expect.objectContaining({ ...policies, goals: expect.any(GoalBoard) }))
    expect(spawn.mock.calls[0]?.[0].goals?.view('a')).toMatchObject({
      role: 'member', goals: [{ id: 'scout', state: 'ready', next: goal.steps[0] }],
    })
    expect(writer).toBeDefined()
    expect(await withRunCheckpoint(join(dir, checkpoint), 'a', endpoint, store => store.load('a'))).toEqual(state)
  })

  it('rejects malformed visibility JSON before opening the MCP transport', async () => {
    await writeFile(path, JSON.stringify(base))
    await writeFile(join(dir, base.tree), JSON.stringify({
      format: 'game-agent.tree/v1', id: 'test', version: 1, root: { type: 'action', action: 'look', args: {} },
    }))
    await writeFile(join(dir, base.visibility), JSON.stringify({
      views: {}, events: { chat: { fields: [], exposeSpeakerRef: 'false' } },
      budget: { maxStringLength: 10, maxArrayItems: 2, maxFieldsPerView: 2 },
    }))
    await expect(runCommand(['--config', path], { line: vi.fn(), json: vi.fn() })).rejects.toThrow(/visibility.*exposeSpeakerRef/)
  })

  it('uses a relative Fleet file without a local tree and releases both ownership locks when output fails', async () => {
    const document = emptyFleet()
    document.agents.push({
      agentId: 'a', account: 'player-8', displayName: 'Scout', realm: { region: 'qa', server: 'one' },
      status: 'paused', tree: { templateId: 'routine', version: 1 }, persona: { ...policies.profile, risk: 'balanced' },
      schedule: { utcOffsetMinutes: 0, windows: [{ start: '07:00', end: '08:00' }] },
      spending: policies.quota.spending, createdAt: 0, updatedAt: 0,
    })
    const { tree: _tree, ...config } = base
    const fleet = { file: 'control.json', account: 'player-8' }
    await writeFile(join(dir, fleet.file), JSON.stringify(document))
    await writeFile(join(dir, config.visibility), JSON.stringify({ views: {}, events: {}, budget: { maxStringLength: 10, maxArrayItems: 2, maxFieldsPerView: 2 } }))
    await writeFile(path, JSON.stringify({ ...config, fleet, checkpoint: 'recovery.json' }))
    const lines: string[] = []
    await expect(runCommand(['--config', path], {
      line(text) {
        lines.push(text)
        if (text.includes('watching fleet control')) throw new Error('output closed')
      },
      json: vi.fn(),
    })).rejects.toThrow('output closed')
    expect(lines.some(line => line.includes('fleet.applied') && line.includes('"status":"paused"'))).toBe(true)
    const files = await readdir(dir)
    expect(files.filter(file => file.endsWith('.lock'))).toEqual([])
    const receipt = files.find(file => file.startsWith('control.json.agent-'))
    expect(receipt).toBeDefined()
    expect(JSON.parse(await readFile(join(dir, receipt!), 'utf8'))).toMatchObject({ fault: 'stopped' })
  })

  it('rejects a trace sharing the checkpoint path before opening the game connection', async () => {
    await writeFile(path, JSON.stringify({ ...base, checkpoint: 'out/state', trace: './out/state' }))
    await expect(runCommand(['--config', path], { line: vi.fn(), json: vi.fn() })).rejects.toThrow('checkpoint')
    expect(await readdir(dir)).toEqual(['agent.json'])
  })

  it.each([
    { trace: './fleet.json' },
    { trace: 'fleet.json.lock' },
    { checkpoint: './fleet.json.lock' },
    { trace: 'visibility.json' },
    { checkpoint: 'runtime', trace: 'runtime.lock.lock' },
  ])('keeps output paths separate from fleet data and locks %j', async paths => {
    const config = { ...base, fleet: { file: 'fleet.json', account: 'account-1' }, ...paths }
    await writeFile(path, JSON.stringify(config))
    await expect(runCommand(['--config', path], { line: vi.fn(), json: vi.fn() })).rejects.toThrow('must be separate')
    expect(await readdir(dir)).toEqual(['agent.json'])
  })
})
