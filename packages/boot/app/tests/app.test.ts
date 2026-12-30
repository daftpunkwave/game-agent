/**
 * Responsibilities: Verify scheduler pacing and fault backoff, and that the kernel host service starts, lists, and stops agents.
 * Contracts: Scheduler tests use a manual timer queue; the host test uses the simulated game with real kernel composition.
 * Constraints: No real timers are left running after a test.
 */
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { AgentRuntimeOptions } from '@game-agent/agent-runtime'
import type { TakeoverCommandStore } from '@game-agent/contracts'
import { TREE_FORMAT } from '@game-agent/behavior-tree'
import { FileResourceCoordinator, FileTakeoverCommandStore, Fleet, emptyFleet } from '@game-agent/fleet'
import { ManualClock, SeededRng, SequentialIds } from '@game-agent/ports'
import { MemoryTraceSink } from '@game-agent/trace'
import { SimulatedGameTransport } from '@game-agent/transport-simulated'
import { AgentScheduler, GameAgentHost, createAppContext, type GameAgentHostConfig, type SchedulableAgent, type TimerPort } from '../src/index.ts'

class ManualTimers implements TimerPort {
  readonly queue: { callback: () => void; delay: number; handle: number }[] = []
  private next = 0
  set(callback: () => void, delay: number): unknown {
    this.next += 1
    this.queue.push({ callback, delay, handle: this.next })
    return this.next
  }
  clear(handle: unknown): void {
    const index = this.queue.findIndex((item) => item.handle === handle)
    if (index >= 0) this.queue.splice(index, 1)
  }
  async fire(): Promise<number> {
    const item = this.queue.shift()
    if (item === undefined) throw new Error('no timer queued')
    item.callback()
    await new Promise((resolve) => setImmediate(resolve))
    return item.delay
  }
}

async function managedAgent(hostConfig: Partial<GameAgentHostConfig> = {}) {
  const ctx = createAppContext()
  onTestFinished(() => ctx.fiber.dispose())
  const clock = new ManualClock(0)
  const timers = new ManualTimers()
  await ctx.plugin(GameAgentHost, { clock, timers, ...hostConfig })
  const ids = new SequentialIds()
  const fleet = new Fleet(emptyFleet(), clock, ids)
  for (const [version, resource] of [[1, 'food'], [2, 'wood']] as const) {
    fleet.publishTemplate({
      format: TREE_FORMAT, id: 'routine', version, root: { type: 'action', action: 'gather', args: { resource } },
    }, 'ops')
  }
  const [profile] = fleet.create({
    namePrefix: 'worker', account: 'account-ref', realm: { region: 'qa', server: 'one' },
    tree: { templateId: 'routine', version: 1 },
    persona: { risk: 'balanced', language: 'en', messagesPerDay: 3 },
    schedule: { utcOffsetMinutes: 0, windows: [{ start: '00:00', end: '01:00' }] },
    spending: { currency: 'credit', dailyLimit: 3, totalLimit: 5 },
  }, 1, 'ops')
  const { agentId, account } = profile!
  const transport = new SimulatedGameTransport({ clock, agents: [agentId], upgradeDurationMs: 1000 })
  const send = vi.spyOn(transport, 'send')
  const options = {
    agentId, account, transport, clock, ids, rng: new SeededRng(1), trace: new MemoryTraceSink(100),
    visibility: { views: { city: { fields: [{ path: 'food' }] } }, events: {}, budget: { maxStringLength: 100, maxArrayItems: 10, maxFieldsPerView: 10 } },
    quota: {}, jitter: { minMs: 0, maxMs: 0 }, delay: async () => {},
  }
  const host = ctx.gameAgents
  const apply = () => host.applyFleet(fleet.control(agentId), options)
  return { agentId, clock, fleet, timers, host, options, transport, send, apply }
}

function enableDispatchFence(transport: SimulatedGameTransport): void {
  Object.defineProperty(transport, 'capabilities', { value: { ...transport.capabilities, supportsDispatchFence: true } })
}

describe('AgentScheduler', () => {
  it('steps immediately, then at the earlier of wakeAt and heartbeat, and backs off on faults', async () => {
    const clock = new ManualClock(0)
    const timers = new ManualTimers()
    const outcomes: (() => Promise<{ wakeAt?: number }>)[] = [
      async () => ({ wakeAt: 5_000 }),
      async () => {
        throw new Error('socket reset')
      },
      async () => {
        throw new Error('socket reset')
      },
      async () => ({}),
    ]
    const faults: number[] = []
    const agent: SchedulableAgent = { step: () => (outcomes.shift() as () => Promise<{ wakeAt?: number }>)(), onWake: () => () => {} }
    const scheduler = new AgentScheduler(agent, { clock, timers, heartbeatMs: 60_000, initialBackoffMs: 1_000, maxBackoffMs: 10_000, onFault: (_error, count) => faults.push(count) })
    scheduler.start()
    expect(await timers.fire()).toBe(0)
    expect(await timers.fire()).toBe(5_000)
    expect(await timers.fire()).toBe(1_000)
    expect(await timers.fire()).toBe(2_000)
    expect(timers.queue[0]?.delay).toBe(60_000)
    expect(faults).toEqual([1, 2])
    expect(scheduler.consecutiveFailures).toBe(0)
    scheduler.stop()
    expect(timers.queue).toHaveLength(0)
  })
})

describe('GameAgentHost', () => {
  it('keeps decision budget paths relative to a published fleet tree after the schedule wrapper', async () => {
    const { agentId, host, fleet, options, timers } = await managedAgent()
    await host.applyFleet(fleet.control(agentId), { ...options, decisionBudget: { path: 'root/1', dailyCalls: 1 } })
    const runtime = host.get(agentId)!
    expect(runtime.status().connected).toBe(true)
    await host.stop(agentId)
    expect(timers.queue).toHaveLength(0)
  })

  it('permanently revokes old runtime handles, even when reapplying the same fleet grant', async () => {
    const { agentId, host, fleet, options, timers, send, transport } = await managedAgent()
    const control = fleet.control(agentId)
    const connect = vi.spyOn(transport, 'connect')
    const close = vi.spyOn(transport, 'close')
    const delayed = Promise.withResolvers<void>()
    const delay = vi.fn(() => delayed.promise)
    await host.applyFleet(control, { ...options, delay })
    const first = host.get(agentId)!
    await timers.fire()
    expect(delay).toHaveBeenCalledOnce()
    delayed.resolve()
    await host.applyFleet(control, options)
    const second = host.get(agentId)!
    expect(second).not.toBe(first)
    await host.stop(agentId)
    expect(host.list()).toEqual([])
    for (const retired of [first, second]) {
      await expect(retired.start()).rejects.toThrow(/control/)
      expect((await retired.step()).status).toBe('failure')
      await retired.settle()
    }
    expect(send).not.toHaveBeenCalled()
    expect(connect).toHaveBeenCalledTimes(2)
    await host.applyFleet(control, options)
    await first.stop()
    expect(close).toHaveBeenCalledTimes(2)
    await timers.fire()
    await host.get(agentId)!.settle()
    expect(send).toHaveBeenCalledOnce()
  })

  it('revokes unmanaged spawns before draining stopAll and does not revoke the owner on duplicate spawn', async () => {
    const { agentId, host, fleet, options, send, timers } = await managedAgent()
    const delayed = Promise.withResolvers<void>()
    const delay = vi.fn(() => delayed.promise)
    const settings = { ...options, tree: fleet.control(agentId).tree!, delay }
    const runtime = await host.spawn(settings)
    await expect(host.spawn(settings)).rejects.toThrow(/already running/)
    await timers.fire()
    expect(delay).toHaveBeenCalledOnce()
    delayed.resolve()
    await host.stopAll()
    await expect(runtime.start()).rejects.toThrow(/control/)
    expect(send).not.toHaveBeenCalled()
    const replacement = await host.spawn(settings)
    await timers.fire()
    await replacement.settle()
    expect(send).toHaveBeenCalledOnce()
  })

  it('does not schedule a pending connection after stopAll revokes its startup', async () => {
    const { agentId, host, fleet, options, transport, timers } = await managedAgent()
    const connecting = Promise.withResolvers<void>()
    const resume = Promise.withResolvers<void>()
    vi.spyOn(transport, 'connect').mockImplementationOnce(async () => {
      connecting.resolve()
      await resume.promise
    })
    const settings = { ...options, tree: fleet.control(agentId).tree! }
    const starting = host.spawn(settings)
    await connecting.promise
    const stopping = host.stopAll()
    resume.resolve()
    await expect(starting).rejects.toThrow(/superseded|control/)
    await stopping
    expect(host.list()).toEqual([])
    expect(timers.queue).toEqual([])
    expect((await host.spawn(settings)).status().connected).toBe(true)
  })

  it('fences a delayed dispatch immediately and acknowledges takeover only after disconnect', async () => {
    const { agentId, host, fleet, options, timers, send, apply } = await managedAgent()
    const initial = fleet.control(agentId)
    const delayed = Promise.withResolvers<void>()
    const delay = vi.fn(() => delayed.promise)
    await host.applyFleet(initial, { ...options, delay })
    const before = host.get(agentId)!
    await timers.fire()
    expect(delay).toHaveBeenCalledOnce()
    const takeover = fleet.beginTakeover(agentId, 'operator', 1_000).takeover!
    delayed.resolve()
    await before.settle()
    expect(send).not.toHaveBeenCalled()
    expect(await apply()).toMatchObject({ agentId, status: 'takeover', connected: false })
    expect(host.takeover(agentId)).toMatchObject({ operator: 'operator', leaseId: takeover.leaseId })
    expect(host.takeover(agentId)?.current()).toBe(true)
    expect(before.agent).toBeUndefined()
    expect(timers.queue).toHaveLength(0)
    await expect(host.applyFleet(initial, options)).rejects.toThrow(/Stale/)
    await expect(host.spawn({ ...options, tree: initial.tree! })).rejects.toThrow(/fleet-managed/)

    fleet.setRollout('routine', { kind: 'staged', targetVersion: 2, percent: 100 }, 'ops')
    fleet.endTakeover(agentId, 'operator', takeover.leaseId)
    await expect(host.applyFleet(fleet.control(agentId), { ...options, account: 'wrong' })).rejects.toThrow(/binding mismatch/)
    expect(await apply()).toMatchObject({ status: 'active', treeVersion: 2, connected: true })
    expect(host.get(agentId)?.blackboard.get('city.food')).toBe(50)
    await timers.fire()
    await host.get(agentId)!.settle()
    expect(send.mock.calls.map(([intent]) => intent.args)).toEqual([{ resource: 'wood' }])
  })

  it('sends takeover commands through the independent transport and persists a terminal record', async () => {
    const { agentId, host, fleet, options, apply } = await managedAgent()
    await apply()
    const takeoverTransport = new SimulatedGameTransport({ clock: options.clock, agents: [agentId], upgradeDurationMs: 1_000 })
    const directory = await mkdtemp(join(tmpdir(), 'game-agent-takeover-'))
    try {
      const takeoverStore = new FileTakeoverCommandStore(join(directory, 'commands.json'))
      const takeover = fleet.beginTakeover(agentId, 'operator', 1_000).takeover!
      const acknowledgment = await host.applyFleet(fleet.control(agentId), { ...options, takeoverTransport, takeoverStore })
      expect(acknowledgment).toMatchObject({ status: 'takeover', connected: false })
      const lease = host.takeover(agentId)
      expect(lease).toBeDefined()
      expect(host.listTakeoverActions(lease!)).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'gather' })]))
      const forgedLease = { ...lease!, current: () => true }
      await expect(Promise.resolve().then(() => host.listTakeoverActions(forgedLease))).rejects.toMatchObject({ code: 'STALE_TAKEOVER' })
      await expect(host.sendTakeover(lease!, { action: 'gather', args: { resource: 'invalid' } })).rejects.toMatchObject({ code: 'TAKEOVER_INVALID_ARGS' })
      const receipt = await host.sendTakeover(lease!, { action: 'gather', args: { resource: 'wood' }, idempotencyKey: 'operator-1' })
      expect(receipt.kind).toBe('completed')
      expect((await takeoverTransport.snapshot(agentId)).views.city).toMatchObject({ wood: 85 })
      expect(await takeoverStore.load(agentId)).toEqual([expect.objectContaining({ leaseId: takeover.leaseId, state: 'succeeded', intent: expect.objectContaining({ idempotencyKey: 'operator-1' }) })])
    } finally {
      await host.stop(agentId)
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('releases a resource owner when runtime startup fails after acquisition', async () => {
    const { agentId, host, fleet, options, transport } = await managedAgent()
    const directory = await mkdtemp(join(tmpdir(), 'game-agent-owner-cleanup-'))
    try {
      const clock = options.clock as ManualClock
      const coordinator = new FileResourceCoordinator(join(directory, 'resources.json'), clock, { capacities: { slot: 1 } })
      enableDispatchFence(transport)
      vi.spyOn(transport, 'connect').mockRejectedValueOnce(new Error('transport unavailable'))
      await expect(host.applyFleet(fleet.control(agentId), { ...options, resourceCoordinator: coordinator })).rejects.toThrow('transport unavailable')
      expect(await coordinator.currentOwner(agentId, clock.now())).toBeUndefined()
    } finally {
      await host.stop(agentId)
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('releases a takeover reservation when the command journal cannot be written', async () => {
    const { agentId, host, fleet, options } = await managedAgent()
    const directory = await mkdtemp(join(tmpdir(), 'game-agent-takeover-journal-'))
    try {
      const clock = options.clock as ManualClock
      const coordinator = new FileResourceCoordinator(join(directory, 'resources.json'), clock, { capacities: { slot: 1 } })
      enableDispatchFence(options.transport)
      const takeoverTransport = new SimulatedGameTransport({ clock, agents: [agentId], upgradeDurationMs: 1_000 })
      enableDispatchFence(takeoverTransport)
      const actions = await takeoverTransport.listActions()
      vi.spyOn(takeoverTransport, 'listActions').mockResolvedValue(actions.map(action => action.name === 'gather'
        ? { ...action, semantics: { costs: [{ resource: 'slot', amount: 1 }] } }
        : action))
      const failingStore: TakeoverCommandStore = { load: async () => [], save: async () => { throw new Error('journal offline') } }
      await host.applyFleet(fleet.control(agentId), { ...options, resourceCoordinator: coordinator })
      const takeover = fleet.beginTakeover(agentId, 'operator', 1_000).takeover!
      await host.applyFleet(fleet.control(agentId), { ...options, resourceCoordinator: coordinator, takeoverTransport, takeoverStore: failingStore })
      await expect(host.sendTakeover(host.takeover(agentId)!, { action: 'gather', args: { resource: 'wood' } })).rejects.toThrow('journal offline')
      expect(await coordinator.inspect()).toEqual([{ resource: 'slot', capacity: 1, reserved: 0, available: 1 }])
      expect(host.takeover(agentId)?.leaseId).toBe(takeover.leaseId)
    } finally {
      await host.stop(agentId)
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('retains a renewed reservation when takeover settlement fails', async () => {
    const { agentId, host, fleet, options } = await managedAgent()
    const directory = await mkdtemp(join(tmpdir(), 'game-agent-takeover-settlement-'))
    try {
      const clock = options.clock as ManualClock
      const local = new FileResourceCoordinator(join(directory, 'resources.json'), clock, { capacities: { slot: 1 }, leaseMs: 30_000 })
      enableDispatchFence(options.transport)
      const takeoverTransport = new SimulatedGameTransport({ clock, agents: [agentId], upgradeDurationMs: 1_000 })
      enableDispatchFence(takeoverTransport)
      const actions = await takeoverTransport.listActions()
      vi.spyOn(takeoverTransport, 'listActions').mockResolvedValue(actions.map(action => action.name === 'gather'
        ? { ...action, semantics: { costs: [{ resource: 'slot', amount: 1 }] } }
        : action))
      let failCommit = true
      const coordinator = {
        acquireOwner: (...args: Parameters<FileResourceCoordinator['acquireOwner']>) => local.acquireOwner(...args),
        renewOwner: (...args: Parameters<FileResourceCoordinator['renewOwner']>) => local.renewOwner(...args),
        releaseOwner: (...args: Parameters<FileResourceCoordinator['releaseOwner']>) => local.releaseOwner(...args),
        currentOwner: (...args: Parameters<FileResourceCoordinator['currentOwner']>) => local.currentOwner(...args),
        transfer: (...args: Parameters<FileResourceCoordinator['transfer']>) => local.transfer(...args),
        reserve: (...args: Parameters<FileResourceCoordinator['reserve']>) => local.reserve(...args),
        renew: (...args: Parameters<FileResourceCoordinator['renew']>) => local.renew(...args),
        release: (...args: Parameters<FileResourceCoordinator['release']>) => local.release(...args),
        commit: async (...args: Parameters<FileResourceCoordinator['commit']>) => {
          if (failCommit) {
            failCommit = false
            throw new Error('commit unavailable')
          }
          return local.commit(...args)
        },
        recover: (...args: Parameters<FileResourceCoordinator['recover']>) => local.recover(...args),
        inspect: (...args: Parameters<FileResourceCoordinator['inspect']>) => local.inspect(...args),
      }
      const takeoverStore = new FileTakeoverCommandStore(join(directory, 'commands.json'))
      const originalSend = takeoverTransport.send.bind(takeoverTransport)
      vi.spyOn(takeoverTransport, 'send').mockImplementation(async intent => {
        clock.advance(100)
        return originalSend(intent)
      })
      await host.applyFleet(fleet.control(agentId), { ...options, resourceCoordinator: coordinator })
      fleet.beginTakeover(agentId, 'operator', 1_000)
      await host.applyFleet(fleet.control(agentId), { ...options, resourceCoordinator: coordinator, takeoverTransport, takeoverStore })
      await expect(host.sendTakeover(host.takeover(agentId)!, { action: 'gather', args: { resource: 'wood' } })).rejects.toThrow('commit unavailable')
      const [record] = await takeoverStore.load(agentId)
      expect(record?.state).toBe('unknown')
      expect(record?.resourceReservation?.leaseUntil).toBe(30_100)
      expect(await local.inspect()).toEqual([{ resource: 'slot', capacity: 1, reserved: 1, available: 0 }])
    } finally {
      await host.stop(agentId).catch(() => {})
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('fails closed when takeover transport does not declare dispatch-fence enforcement', async () => {
    const { agentId, host, fleet, options } = await managedAgent()
    const directory = await mkdtemp(join(tmpdir(), 'game-agent-takeover-fence-'))
    try {
      const clock = options.clock as ManualClock
      const coordinator = new FileResourceCoordinator(join(directory, 'resources.json'), clock, { capacities: { slot: 1 } })
      const takeoverTransport = new SimulatedGameTransport({ clock, agents: [agentId], upgradeDurationMs: 1_000 })
      enableDispatchFence(options.transport)
      await host.applyFleet(fleet.control(agentId), { ...options, resourceCoordinator: coordinator })
      fleet.beginTakeover(agentId, 'operator', 1_000)
      await expect(host.applyFleet(fleet.control(agentId), { ...options, resourceCoordinator: coordinator, takeoverTransport })).rejects.toMatchObject({ code: 'TAKEOVER_DISPATCH_FENCE_UNSUPPORTED' })
      expect(await coordinator.currentOwner(agentId, clock.now())).toBeUndefined()
    } finally {
      await host.stop(agentId)
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('fails closed when the active runtime transport does not enforce dispatch fences', async () => {
    const { agentId, host, fleet, options } = await managedAgent()
    const directory = await mkdtemp(join(tmpdir(), 'game-agent-active-fence-'))
    try {
      const clock = options.clock as ManualClock
      const coordinator = new FileResourceCoordinator(join(directory, 'resources.json'), clock, { capacities: { slot: 1 } })
      await expect(host.applyFleet(fleet.control(agentId), { ...options, resourceCoordinator: coordinator })).rejects.toMatchObject({ code: 'TAKEOVER_DISPATCH_FENCE_UNSUPPORTED' })
      expect(await coordinator.currentOwner(agentId, clock.now())).toBeUndefined()
    } finally {
      await host.stop(agentId)
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('restarts a stable owner identity with a fresh process epoch', async () => {
    const { agentId, host, fleet, options } = await managedAgent({ ownerId: 'stable-host' })
    const directory = await mkdtemp(join(tmpdir(), 'game-agent-owner-restart-'))
    try {
      const clock = options.clock as ManualClock
      const coordinator = new FileResourceCoordinator(join(directory, 'resources.json'), clock, { capacities: { slot: 1 }, leaseMs: 1 })
      await coordinator.acquireOwner({ agentId, ownerId: 'stable-host', epoch: 1 }, clock.now(), 1)
      clock.advance(2)
      enableDispatchFence(options.transport)
      await host.applyFleet(fleet.control(agentId), { ...options, resourceCoordinator: coordinator })
      const owner = await coordinator.currentOwner(agentId, clock.now())
      expect(owner?.ownerId).toBe('stable-host')
      expect(owner?.epoch).toBeGreaterThan(1)
      clock.advance(2)
      await host.applyFleet(fleet.control(agentId), { ...options, resourceCoordinator: coordinator })
      const renewed = await coordinator.currentOwner(agentId, clock.now())
      expect(renewed?.epoch).toBeGreaterThan(owner?.epoch ?? 0)
    } finally {
      await host.stop(agentId)
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('uses the injected monotonic generation source for owner acquisition', async () => {
    let calls = 0
    const { agentId, host, fleet, options } = await managedAgent({ ownerId: 'injected-generation-host', processGeneration: { next: () => { calls += 1; return 40 } } })
    const directory = await mkdtemp(join(tmpdir(), 'game-agent-owner-generation-source-'))
    try {
      const clock = options.clock as ManualClock
      const coordinator = new FileResourceCoordinator(join(directory, 'resources.json'), clock, { capacities: { slot: 1 }, leaseMs: 1 })
      enableDispatchFence(options.transport)
      await host.applyFleet(fleet.control(agentId), { ...options, resourceCoordinator: coordinator })
      const owner = await coordinator.currentOwner(agentId, clock.now())
      expect(owner?.epoch).toBeGreaterThanOrEqual(40)
      expect(calls).toBe(1)
    } finally {
      await host.stop(agentId)
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('advances the owner epoch after an applied acquire response is lost', async () => {
    const { agentId, host, fleet, options } = await managedAgent({ ownerId: 'lost-response-host' })
    const directory = await mkdtemp(join(tmpdir(), 'game-agent-owner-response-loss-'))
    try {
      const clock = options.clock as ManualClock
      const local = new FileResourceCoordinator(join(directory, 'resources.json'), clock, { capacities: { slot: 1 }, leaseMs: 1 })
      let loseResponse = true
      const coordinator = {
        acquireOwner: async (...args: Parameters<FileResourceCoordinator['acquireOwner']>) => {
          const owner = await local.acquireOwner(...args)
          if (loseResponse) {
            loseResponse = false
            throw new Error('owner response lost')
          }
          return owner
        },
        renewOwner: (...args: Parameters<FileResourceCoordinator['renewOwner']>) => local.renewOwner(...args),
        releaseOwner: (...args: Parameters<FileResourceCoordinator['releaseOwner']>) => local.releaseOwner(...args),
        currentOwner: (...args: Parameters<FileResourceCoordinator['currentOwner']>) => local.currentOwner(...args),
        transfer: (...args: Parameters<FileResourceCoordinator['transfer']>) => local.transfer(...args),
        reserve: (...args: Parameters<FileResourceCoordinator['reserve']>) => local.reserve(...args),
        renew: (...args: Parameters<FileResourceCoordinator['renew']>) => local.renew(...args),
        release: (...args: Parameters<FileResourceCoordinator['release']>) => local.release(...args),
        commit: (...args: Parameters<FileResourceCoordinator['commit']>) => local.commit(...args),
        recover: (...args: Parameters<FileResourceCoordinator['recover']>) => local.recover(...args),
        inspect: (...args: Parameters<FileResourceCoordinator['inspect']>) => local.inspect(...args),
      }
      enableDispatchFence(options.transport)
      await expect(host.applyFleet(fleet.control(agentId), { ...options, resourceCoordinator: coordinator })).rejects.toThrow('owner response lost')
      clock.advance(2)
      await host.applyFleet(fleet.control(agentId), { ...options, resourceCoordinator: coordinator })
      const owner = await local.currentOwner(agentId, clock.now())
      expect(owner?.ownerId).toBe('lost-response-host')
      expect(owner?.epoch).toBeGreaterThan(0)
      await host.stop(agentId)
    } finally {
      await host.stop(agentId)
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('retains a resource owner locally when release transport fails', async () => {
    const { agentId, host, fleet, options } = await managedAgent({ ownerId: 'release-retry-host' })
    const directory = await mkdtemp(join(tmpdir(), 'game-agent-owner-release-retry-'))
    try {
      const clock = options.clock as ManualClock
      const local = new FileResourceCoordinator(join(directory, 'resources.json'), clock, { capacities: { slot: 1 } })
      let failRelease = true
      const coordinator = {
        acquireOwner: (...args: Parameters<FileResourceCoordinator['acquireOwner']>) => local.acquireOwner(...args),
        renewOwner: (...args: Parameters<FileResourceCoordinator['renewOwner']>) => local.renewOwner(...args),
        releaseOwner: async (...args: Parameters<FileResourceCoordinator['releaseOwner']>) => { if (failRelease) throw new Error('release transport failed'); return local.releaseOwner(...args) },
        currentOwner: (...args: Parameters<FileResourceCoordinator['currentOwner']>) => local.currentOwner(...args),
        transfer: (...args: Parameters<FileResourceCoordinator['transfer']>) => local.transfer(...args),
        reserve: (...args: Parameters<FileResourceCoordinator['reserve']>) => local.reserve(...args),
        renew: (...args: Parameters<FileResourceCoordinator['renew']>) => local.renew(...args),
        release: (...args: Parameters<FileResourceCoordinator['release']>) => local.release(...args),
        commit: (...args: Parameters<FileResourceCoordinator['commit']>) => local.commit(...args),
        recover: (...args: Parameters<FileResourceCoordinator['recover']>) => local.recover(...args),
        inspect: (...args: Parameters<FileResourceCoordinator['inspect']>) => local.inspect(...args),
      }
      enableDispatchFence(options.transport)
      await host.applyFleet(fleet.control(agentId), { ...options, resourceCoordinator: coordinator })
      await expect(host.stop(agentId)).rejects.toThrow('release transport failed')
      expect(await local.currentOwner(agentId, clock.now())).toBeDefined()
      failRelease = false
      await host.stop(agentId)
      expect(await local.currentOwner(agentId, clock.now())).toBeUndefined()
    } finally {
      await host.stop(agentId).catch(() => {})
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('blocks handback when a persisted takeover command still needs reconciliation', async () => {
    const { agentId, host, fleet, options } = await managedAgent()
    const directory = await mkdtemp(join(tmpdir(), 'game-agent-handback-recovery-'))
    try {
      const takeoverStore = new FileTakeoverCommandStore(join(directory, 'commands.json'))
      await takeoverStore.save(agentId, [{
        format: 'game-agent.takeover/v1', agentId, account: options.account, leaseId: 'lease-old', state: 'unknown', issuedAt: 0, updatedAt: 0,
        intent: { intentId: 'intent-old', agentId, action: 'gather', args: { resource: 'food' }, source: 'operator', issuedAt: 0, idempotencyKey: 'operator-old' },
      }])
      await expect(host.applyFleet(fleet.control(agentId), { ...options, takeoverStore })).rejects.toMatchObject({ code: 'TAKEOVER_COMMAND_UNCERTAIN' })
    } finally {
      await host.stop(agentId)
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('turns a takeover transport hang into an unknown command within the configured timeout', async () => {
    const { agentId, host, fleet, options } = await managedAgent({ takeoverSendTimeoutMs: 5 })
    const takeoverTransport = new SimulatedGameTransport({ clock: options.clock, agents: [agentId], upgradeDurationMs: 1_000 })
    const directory = await mkdtemp(join(tmpdir(), 'game-agent-takeover-timeout-'))
    try {
      const takeoverStore = new FileTakeoverCommandStore(join(directory, 'commands.json'))
      fleet.beginTakeover(agentId, 'operator', 1_000)
      await host.applyFleet(fleet.control(agentId), { ...options, takeoverTransport, takeoverStore })
      const lease = host.takeover(agentId)!
      vi.spyOn(takeoverTransport, 'send').mockImplementation(() => new Promise(() => {}))
      await expect(host.sendTakeover(lease, { action: 'gather', args: { resource: 'wood' } })).rejects.toMatchObject({ code: 'TAKEOVER_SEND_TIMEOUT' })
      expect((await takeoverStore.load(agentId))[0]?.state).toBe('unknown')
    } finally {
      await host.stop(agentId)
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('closes a takeover transport when connection setup fails', async () => {
    const { agentId, host, fleet, options } = await managedAgent()
    const takeoverTransport = new SimulatedGameTransport({ clock: options.clock, agents: [agentId], upgradeDurationMs: 1_000 })
    const close = vi.spyOn(takeoverTransport, 'close')
    vi.spyOn(takeoverTransport, 'connect').mockRejectedValueOnce(new Error('takeover offline'))
    fleet.beginTakeover(agentId, 'operator', 1_000)
    await expect(host.applyFleet(fleet.control(agentId), { ...options, takeoverTransport })).rejects.toThrow('takeover offline')
    expect(close).toHaveBeenCalledOnce()
    expect(host.takeover(agentId)).toBeUndefined()
    await host.stop(agentId)
  })

  it('rechecks profile spending after a pause and preserves earlier usage across handback', async () => {
    const { agentId, host, fleet, timers, transport, send, apply } = await managedAgent()
    const actions = await transport.listActions()
    vi.spyOn(transport, 'listActions').mockResolvedValue(actions.map(action => action.name === 'gather'
      ? { ...action, consumesResources: true, semantics: { costs: [{ resource: 'credit', amount: 1 }] } }
      : action))
    await apply()
    await timers.fire()
    await host.get(agentId)!.settle()
    expect(send).toHaveBeenCalledOnce()
    fleet.setActive([agentId], false, 'ops')
    expect(await apply()).toMatchObject({ status: 'paused', connected: false })
    fleet.adjustSpending([agentId], { dailyLimit: 1 }, 'ops')
    fleet.setActive([agentId], true, 'ops')
    await apply()
    expect(host.get(agentId)?.blackboard.get('city.food')).toBe(75)
    await timers.fire()
    await host.get(agentId)!.settle()
    expect(send).toHaveBeenCalledOnce()
    fleet.release([agentId], 'ops')
    expect(await apply()).toMatchObject({ status: 'released', connected: false })
    expect(host.get(agentId)).toBeUndefined()
  })

  it('hosts agents as a kernel service and stops them on demand', async () => {
    const ctx = createAppContext()
    const clock = new ManualClock(0)
    const timers = new ManualTimers()
    await ctx.plugin(GameAgentHost, { clock, timers })
    const transport = new SimulatedGameTransport({ clock, agents: ['a1'], upgradeDurationMs: 1_000 })
    const options: AgentRuntimeOptions = {
      agentId: 'a1',
      transport,
      tree: { format: TREE_FORMAT, id: 't', version: 1, root: { type: 'action', action: 'gather', args: { resource: 'food' } } },
      visibility: { views: { city: { fields: [{ path: 'food' }] } }, events: {}, budget: { maxStringLength: 100, maxArrayItems: 10, maxFieldsPerView: 10 } },
      quota: {},
      jitter: { minMs: 0, maxMs: 0 },
      clock,
      rng: new SeededRng(1),
      ids: new SequentialIds(),
      delay: async () => {},
      trace: new MemoryTraceSink(50),
    }
    const runtime = await ctx.gameAgents.spawn(options)
    const agent = runtime.agent!
    expect(agent.id).toBe('a1')
    expect(ctx.agents.get(agent.id)).toBe(agent)
    expect(ctx.gameAgents.list().map((status) => `${status.agentId}:${status.connected}`)).toEqual(['a1:true'])
    await timers.fire()
    await ctx.gameAgents.get('a1')?.settle()
    expect(ctx.gameAgents.get('a1')?.blackboard.get('city.food')).toBe(50)
    await ctx.gameAgents.stop('a1')
    expect(ctx.agents.get(agent.id)).toBeUndefined()
    expect(ctx.gameAgents.list()).toEqual([])
    const replacement = await ctx.gameAgents.spawn(options)
    expect(replacement.agent).not.toBe(agent)
    expect(ctx.agents.get(agent.id)).toBe(replacement.agent)
    await ctx.fiber.dispose()
    expect(replacement.agent).toBeUndefined()
    expect(replacement.status().connected).toBe(false)
    expect(timers.queue).toEqual([])
  })
})
