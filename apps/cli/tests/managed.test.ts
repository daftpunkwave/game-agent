/**
 * Responsibilities: Exercise the local fleet watcher, CLI mutations, and acknowledgement reader together.
 * Contracts: Only the live owner of a fresh matching revision can confirm the transition.
 * Constraints: Use a temporary document and simulated game. Keep scheduler steps under test control.
 */
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished, vi } from 'vitest'
import { createAppContext, GameAgentHost } from '@game-agent/app'
import { TREE_FORMAT } from '@game-agent/behavior-tree'
import { emptyFleet, Fleet, saveFleetDocument } from '@game-agent/fleet'
import { ManualClock, SeededRng, SequentialIds } from '@game-agent/ports'
import { MemoryTraceSink } from '@game-agent/trace'
import { SimulatedGameTransport } from '@game-agent/transport-simulated'
import { main } from '../src/main.ts'
import { watchFleet } from '../src/managed.ts'

async function fixture(existingFile?: string) {
  const dir = await mkdtemp(join(tmpdir(), 'game-agent-fleet-'))
  const file = existingFile ?? join(dir, 'fleet.json')
  const ctx = createAppContext()
  const clock = new ManualClock(0)
  const ids = new SequentialIds()
  let watcher: Awaited<ReturnType<typeof watchFleet>> | undefined
  onTestFinished(async () => {
    await watcher?.stop()
    await ctx.fiber.dispose()
    await rm(dir, { recursive: true, force: true })
  })
  await ctx.plugin(GameAgentHost, { clock, timers: { set: () => 1, clear: () => {} } })
  const host = ctx.gameAgents
  const fleet = new Fleet(emptyFleet(), clock, ids)
  fleet.publishTemplate({
    format: TREE_FORMAT, id: 'routine', version: 1, root: { type: 'action', action: 'gather', args: { resource: 'food' } },
  }, 'ops')
  const [agent] = fleet.create({
    namePrefix: 'worker', account: 'account-ref', realm: { region: 'qa', server: 'one' },
    tree: { templateId: 'routine', version: 1 },
    persona: { risk: 'balanced', language: 'en', messagesPerDay: 3 },
    schedule: { utcOffsetMinutes: 0, windows: [{ start: '00:00', end: '01:00' }] },
    spending: { currency: 'credit', dailyLimit: 3, totalLimit: 5 },
  }, 1, 'ops')
  const { agentId, account } = agent!
  if (!existingFile) await saveFleetDocument(file, fleet.document)
  const transport = new SimulatedGameTransport({ clock, agents: [agentId], upgradeDurationMs: 1000 })
  const options = {
    agentId, transport, clock, ids, rng: new SeededRng(1), trace: new MemoryTraceSink(100),
    visibility: { views: { city: { fields: [{ path: 'food' }] } }, events: {}, budget: { maxStringLength: 100, maxArrayItems: 10, maxFieldsPerView: 10 } },
    quota: {}, jitter: { minMs: 0, maxMs: 0 }, delay: async () => {},
  }
  const start = async (pollMs = 60_000) => watcher = await watchFleet(host, { file, account, pollMs }, options)
  const command = async (action: string) => {
    const out = { line: vi.fn(), json: vi.fn() }
    const code = await main(['fleet', action, '--file', file, '--agent', agentId, '--operator', 'ops', '--json'], out)
    return { code, report: out.json.mock.calls[0]?.[0] }
  }
  return { dir, file, agentId, host, start, transport, command }
}

it('confirms a takeover after the in-flight send drains and rejects stale receipts during handback', async () => {
  const { agentId, host, start, transport, command } = await fixture()
  expect(await command('status')).toMatchObject({ code: 1, report: { reason: 'missing' } })
  const watcher = await start()
  await expect(start()).rejects.toThrow(/FILE_LOCK_TIMEOUT/)
  expect(await command('status')).toMatchObject({ code: 0, report: { confirmed: true, applied: { status: 'active', connected: true } } })
  const sending = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  const send = transport.send.bind(transport)
  vi.spyOn(transport, 'send').mockImplementationOnce(async intent => {
    sending.resolve()
    await release.promise
    return send(intent)
  })
  const runtime = host.get(agentId)!
  await runtime.step()
  await sending.promise
  let handoff: Promise<void> | undefined
  try {
    expect((await command('takeover')).code).toBe(0)
    handoff = watcher.refresh()
    expect(await command('status')).toMatchObject({ code: 1, report: { confirmed: false, reason: 'revision-mismatch' } })
  } finally {
    release.resolve()
  }
  await handoff
  expect(runtime.agent).toBeUndefined()
  expect(await command('status')).toMatchObject({ code: 0, report: { applied: { status: 'takeover', connected: false } } })
  expect((await command('handback')).code).toBe(0)
  expect((await command('status')).code).toBe(1)
  await watcher.refresh()
  expect(host.get(agentId)?.status().connected).toBe(true)
  await watcher.stop()
  expect(await command('status')).toMatchObject({ code: 1, report: { reason: 'stopped' } })
})

it('rejects expired or corrupt acknowledgements and suspends writes on an unreadable document', async () => {
  const { dir, file, agentId, host, start, command } = await fixture()
  const watcher = await start()
  const receipt = join(dir, (await readdir(dir)).find(name => name.includes('.agent-') && name.endsWith('.json'))!)
  const record = JSON.parse(await readFile(receipt, 'utf8'))
  await writeFile(receipt, JSON.stringify({ ...record, at: 0, expiresAt: 1 }))
  expect(await command('status')).toMatchObject({ code: 1, report: { reason: 'expired' } })
  await writeFile(receipt, JSON.stringify({ ...record, fault: 'confirmed' }))
  expect(await command('status')).toMatchObject({ code: 1, report: { reason: 'unreadable' } })
  const saved = await readFile(file)
  await writeFile(file, '{')
  await expect(watcher.refresh()).rejects.toThrow()
  expect((await command('status')).code).toBe(2)
  expect(host.get(agentId)).toBeUndefined()
  await writeFile(file, saved)
  expect(await command('status')).toMatchObject({ code: 1, report: { reason: 'fleet.read.failed' } })
  await watcher.refresh()
  expect((await command('status')).code).toBe(0)

  const lock = join(dir, (await readdir(dir)).find(name => name.includes('.account-') && name.endsWith('.lock'))!)
  await rm(lock)
  expect(await command('status')).toMatchObject({ code: 1, report: { reason: 'owner-unavailable' } })
  await expect(watcher.refresh()).rejects.toThrow()
  expect(host.get(agentId)).toBeUndefined()
})

it('fences an old watcher and preserves a same-PID successor through refresh and shutdown', async () => {
  const { dir, file, agentId, host, start, transport, command } = await fixture()
  const first = await start()
  const send = vi.spyOn(transport, 'send')
  const files = await readdir(dir)
  const receipt = join(dir, files.find(name => name.includes('.agent-') && name.endsWith('.json'))!)
  const previous = await readFile(receipt, 'utf8')
  const locks = files.filter(name => name.endsWith('.lock')).map(name => join(dir, name))
  expect(locks).toHaveLength(2)
  await Promise.all(locks.map(lock => rm(lock)))

  const replacement = await fixture(file)
  const second = await replacement.start()
  const current = await readFile(receipt, 'utf8')
  await writeFile(receipt, previous)
  expect(await command('status')).toMatchObject({ code: 1, report: { reason: 'owner-changed' } })
  await writeFile(receipt, current)
  const oldRuntime = host.get(agentId)!
  expect(await oldRuntime.step()).toMatchObject({ status: 'failure' })
  await oldRuntime.settle()
  expect(send).not.toHaveBeenCalled()
  await expect(first.refresh()).rejects.toThrow('ownership lost')
  expect(host.get(agentId)).toBeUndefined()
  expect(await readFile(receipt, 'utf8')).toBe(current)
  await first.stop()
  expect(await readFile(receipt, 'utf8')).toBe(current)
  expect(await command('status')).toMatchObject({ code: 0, report: { confirmed: true } })
  await expect(start()).rejects.toThrow(/FILE_LOCK_TIMEOUT/)
  await second.refresh()
  expect(replacement.host.get(agentId)?.status().connected).toBe(true)
})

it('observes operator changes on a periodic refresh', async () => {
  const { agentId, host, start, command } = await fixture()
  await start(100)
  expect((await command('takeover')).code).toBe(0)
  await vi.waitFor(async () => {
    expect(host.get(agentId)).toBeUndefined()
    expect((await command('status')).code).toBe(0)
  }, { timeout: 3000 })
})
