/**
 * Responsibilities: Verify atomic cross-process resource reservations, fencing, leases, and durable recovery.
 * Contracts: At most the configured capacity is held or committed, stale tokens cannot settle a newer claim, and equivalent recovery reuses a live claim.
 * Constraints: Uses a temporary local file and deterministic clock and ids.
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ManualClock } from '@game-agent/ports'
import { FileResourceCoordinator, loadResourceCoordinator } from '../src/index.ts'

let temporary: string | undefined
afterEach(async () => {
  if (temporary !== undefined) await rm(temporary, { recursive: true, force: true })
  temporary = undefined
})

async function fixture() {
  temporary = await mkdtemp(join(tmpdir(), 'game-agent-resources-'))
  const path = join(temporary, 'resources.json')
  const clock = new ManualClock(100)
  const first = new FileResourceCoordinator(path, clock, { capacities: { ore: 3 }, leaseMs: 50, ids: { next: prefix => `first_${prefix}` } })
  const second = new FileResourceCoordinator(path, clock, { ids: { next: prefix => `second_${prefix}` } })
  return { path, clock, first, second }
}

describe('file resource coordination', () => {
  it('admits only one of two concurrent claims that exceed shared capacity', async () => {
    const { first, second } = await fixture()
    const [left, right] = await Promise.all([
      first.reserve({ agentId: 'npc-a', intentId: 'intent-a', costs: [{ resource: 'ore', amount: 2 }], now: 100 }),
      second.reserve({ agentId: 'npc-b', intentId: 'intent-b', costs: [{ resource: 'ore', amount: 2 }], now: 100 }),
    ])
    expect([left.granted, right.granted].filter(Boolean)).toHaveLength(1)
    expect(await first.inspect()).toEqual([{ resource: 'ore', capacity: 3, reserved: 2, available: 1 }])
  })

  it('rejects a reservation based on a stale revision', async () => {
    const { first, second } = await fixture()
    const revision = await first.readRevision()
    const winner = await first.reserveAtRevision({ agentId: 'npc-a', intentId: 'intent-a', costs: [{ resource: 'ore', amount: 1 }], now: 100 }, revision)
    expect(winner).toMatchObject({ granted: true })
    await expect(second.reserveAtRevision({ agentId: 'npc-b', intentId: 'intent-b', costs: [{ resource: 'ore', amount: 1 }], now: 100 }, revision))
      .rejects.toMatchObject({ code: 'RESOURCE_CAS_CONFLICT' })
    expect(await first.readRevision()).toBeGreaterThan(revision)
  })

  it('reports configured capacities before the first mutation', async () => {
    const { first } = await fixture()
    expect(await first.inspect()).toEqual([{ resource: 'ore', capacity: 3, reserved: 0, available: 3 }])
  })

  it('is idempotent for a live intent and releases capacity after refusal', async () => {
    const { first } = await fixture()
    const request = { agentId: 'npc-a', intentId: 'intent-a', costs: [{ resource: 'ore', amount: 2 }], now: 100 } as const
    const original = await first.reserve(request)
    expect(original.granted).toBe(true)
    const repeated = await first.reserve(request)
    expect(repeated).toEqual(original)
    if (original.granted) await first.release(original.reservation)
    expect(await first.reserve({ ...request, agentId: 'npc-b', intentId: 'intent-b' })).toMatchObject({ granted: true })
  })

  it('rejects a live intent retry when its costs change', async () => {
    const { first } = await fixture()
    const original = await first.reserve({ agentId: 'npc-a', intentId: 'intent-a', costs: [{ resource: 'ore', amount: 1 }], now: 100 })
    expect(original).toMatchObject({ granted: true })
    await expect(first.reserve({ agentId: 'npc-a', intentId: 'intent-a', costs: [{ resource: 'ore', amount: 2 }], now: 100 })).resolves.toEqual({ granted: false, reason: 'invalid' })
  })

  it('recovers a live claim, fences stale tokens, and expires an abandoned claim', async () => {
    const { first, second, clock, path } = await fixture()
    const result = await first.reserve({ agentId: 'npc-a', intentId: 'intent-a', costs: [{ resource: 'ore', amount: 1 }], now: 100 })
    expect(result.granted).toBe(true)
    if (!result.granted) return
    expect(result.reservation.leaseUntil).toBe(150)
    expect(await second.recover('npc-a', 'intent-a', 100)).toEqual(result.reservation)
    await expect(second.commit({ ...result.reservation, fencingToken: 99 })).rejects.toMatchObject({ code: 'RESOURCE_STALE' })
    clock.advance(51)
    expect(await second.recover('npc-a', 'intent-a', clock.now())).toBeUndefined()
    expect((await loadResourceCoordinator(path)).claims[0]).toMatchObject({ state: 'expired', leaseUntil: 150 })
    const replacement = await second.reserve({ agentId: 'npc-b', intentId: 'intent-b', costs: [{ resource: 'ore', amount: 3 }], now: clock.now() })
    expect(replacement).toEqual({ granted: true, reservation: expect.any(Object) })
    await expect(first.commit(result.reservation)).rejects.toMatchObject({ code: 'RESOURCE_STALE' })
    const saved = await loadResourceCoordinator(path)
    expect(saved.claims.map(claim => claim.state)).toEqual(['expired', 'held'])
  })

  it('fences the previous host after an owner transfer and rejects epoch replay', async () => {
    const { first, second, clock } = await fixture()
    const ownerA = await first.acquireOwner({ agentId: 'npc-a', ownerId: 'host-a', epoch: 1 }, clock.now())
    const claim = await first.reserve({ agentId: 'npc-a', intentId: 'intent-a', costs: [{ resource: 'ore', amount: 1 }], now: clock.now(), owner: ownerA })
    expect(claim.granted).toBe(true)
    if (!claim.granted) return
    const ownerB = await second.acquireOwner({ agentId: 'npc-a', ownerId: 'host-b', epoch: 2 }, clock.now())
    await expect(first.renew(claim.reservation, clock.now())).resolves.toBeUndefined()
    await expect(first.commit(claim.reservation)).rejects.toMatchObject({ code: 'RESOURCE_OWNER_STALE' })
    expect(await second.recover('npc-a', 'intent-a', clock.now(), ownerB)).toBeUndefined()
    await expect(second.acquireOwner({ agentId: 'npc-a', ownerId: 'host-c', epoch: 1 }, clock.now())).rejects.toMatchObject({ code: 'RESOURCE_OWNER_STALE' })
  })

  it('transfers a held reservation to the new owner before settlement', async () => {
    const { first, second, clock } = await fixture()
    const ownerA = await first.acquireOwner({ agentId: 'npc-a', ownerId: 'host-a', epoch: 1 }, clock.now())
    const claim = await first.reserve({ agentId: 'npc-a', intentId: 'intent-transfer', costs: [{ resource: 'ore', amount: 1 }], now: clock.now(), owner: ownerA })
    expect(claim.granted).toBe(true)
    if (!claim.granted) return
    const ownerB = await second.acquireOwner({ agentId: 'npc-a', ownerId: 'host-b', epoch: 2 }, clock.now())
    const transferred = await second.transfer('npc-a', 'intent-transfer', ownerB, clock.now())
    expect(transferred).toMatchObject({ agentId: 'npc-a', intentId: 'intent-transfer', owner: ownerB })
    if (transferred === undefined) return
    await expect(first.commit(claim.reservation)).rejects.toMatchObject({ code: 'RESOURCE_STALE' })
    await expect(second.commit(transferred)).resolves.toBeUndefined()
    expect(await second.inspect()).toEqual([{ resource: 'ore', capacity: 3, reserved: 1, available: 2 }])
  })

  it('promotes an expired owner with the same epoch to a new generation', async () => {
    const { first, clock } = await fixture()
    await first.acquireOwner({ agentId: 'npc-a', ownerId: 'host-a', epoch: 1 }, clock.now(), 10)
    clock.advance(11)
    const replacement = await first.acquireOwner({ agentId: 'npc-a', ownerId: 'host-a', epoch: 1 }, clock.now(), 10)
    expect(replacement.epoch).toBe(2)
  })

  it('fences a same-epoch process incarnation while the first lease is live', async () => {
    const { first, clock } = await fixture()
    const owner = await first.acquireOwner({ agentId: 'npc-a', ownerId: 'stable-host', epoch: 1, instanceId: 'process-a' }, clock.now(), 10)
    await expect(first.acquireOwner({ agentId: 'npc-a', ownerId: 'stable-host', epoch: 1, instanceId: 'process-b' }, clock.now(), 10)).rejects.toMatchObject({ code: 'RESOURCE_OWNER_STALE' })
    expect(owner.instanceId).toBe('process-a')
  })

  it('clears an expired owner before allowing legacy reservations and promotes a replacement epoch', async () => {
    const { first, clock } = await fixture()
    await first.acquireOwner({ agentId: 'npc-a', ownerId: 'host-a', epoch: 1 }, clock.now(), 10)
    clock.advance(11)
    await expect(first.reserve({ agentId: 'npc-a', intentId: 'legacy-after-expiry', costs: [{ resource: 'ore', amount: 1 }], now: clock.now() })).resolves.toMatchObject({ granted: true })
    const ownerB = await first.acquireOwner({ agentId: 'npc-a', ownerId: 'host-b', epoch: 1 }, clock.now(), 10)
    expect(ownerB.ownerId).toBe('host-b')
    expect(ownerB.epoch).toBe(2)
  })

  it('rejects ownerless recovery while a current owner is active', async () => {
    const { first, clock } = await fixture()
    const claim = await first.reserve({ agentId: 'npc-a', intentId: 'legacy-recovery', costs: [{ resource: 'ore', amount: 1 }], now: clock.now() })
    expect(claim.granted).toBe(true)
    await first.acquireOwner({ agentId: 'npc-a', ownerId: 'host-a', epoch: 1 }, clock.now())
    expect(await first.recover('npc-a', 'legacy-recovery', clock.now())).toBeUndefined()
  })

  it('does not replay an owner-fenced claim after its owner lease expires', async () => {
    const { first, clock } = await fixture()
    const owner = await first.acquireOwner({ agentId: 'npc-a', ownerId: 'host-a', epoch: 1 }, clock.now(), 10)
    const claim = await first.reserve({ agentId: 'npc-a', intentId: 'fenced-replay', costs: [{ resource: 'ore', amount: 1 }], now: clock.now(), owner })
    expect(claim.granted).toBe(true)
    clock.advance(11)
    await expect(first.reserve({ agentId: 'npc-a', intentId: 'fenced-replay', costs: [{ resource: 'ore', amount: 1 }], now: clock.now() })).rejects.toMatchObject({ code: 'RESOURCE_OWNER_STALE' })
  })

  it('does not return an old owner claim when a new owner retries the same intent', async () => {
    const { first, clock } = await fixture()
    const ownerA = await first.acquireOwner({ agentId: 'npc-a', ownerId: 'host-a', epoch: 1 }, clock.now())
    const claim = await first.reserve({ agentId: 'npc-a', intentId: 'handoff-retry', costs: [{ resource: 'ore', amount: 1 }], now: clock.now(), owner: ownerA })
    expect(claim.granted).toBe(true)
    await first.acquireOwner({ agentId: 'npc-a', ownerId: 'host-b', epoch: 2 }, clock.now())
    const ownerB = await first.currentOwner('npc-a', clock.now())
    expect(ownerB).toBeDefined()
    if (ownerB === undefined) return
    await expect(first.reserve({ agentId: 'npc-a', intentId: 'handoff-retry', costs: [{ resource: 'ore', amount: 1 }], now: clock.now(), owner: ownerB })).rejects.toMatchObject({ code: 'RESOURCE_OWNER_STALE' })
  })

  it('keeps release idempotent after an owner has changed', async () => {
    const { first, clock } = await fixture()
    const ownerA = await first.acquireOwner({ agentId: 'npc-a', ownerId: 'host-a', epoch: 1 }, clock.now())
    const claim = await first.reserve({ agentId: 'npc-a', intentId: 'release-retry', costs: [{ resource: 'ore', amount: 1 }], now: clock.now(), owner: ownerA })
    expect(claim.granted).toBe(true)
    if (!claim.granted) return
    await first.release(claim.reservation)
    await first.acquireOwner({ agentId: 'npc-a', ownerId: 'host-b', epoch: 2 }, clock.now())
    await expect(first.release(claim.reservation)).resolves.toBeUndefined()
  })

  it('lets a restarted host acquire a fenced owner after the previous lease expires', async () => {
    const { first, second, clock } = await fixture()
    await first.acquireOwner({ agentId: 'npc-a', ownerId: 'host-a', epoch: 7 }, clock.now(), 10)
    clock.advance(11)
    const restarted = await second.acquireOwner({ agentId: 'npc-a', ownerId: 'host-b', epoch: 7 }, clock.now(), 10)
    expect(restarted).toMatchObject({ ownerId: 'host-b', epoch: 8 })
  })

  it('does not allow an ownerless legacy claim to settle after owner fencing begins', async () => {
    const { first, clock } = await fixture()
    const claim = await first.reserve({ agentId: 'npc-a', intentId: 'legacy', costs: [{ resource: 'ore', amount: 1 }], now: clock.now() })
    expect(claim.granted).toBe(true)
    if (!claim.granted) return
    await first.acquireOwner({ agentId: 'npc-a', ownerId: 'host-a', epoch: 1 }, clock.now())
    await expect(first.commit(claim.reservation)).rejects.toMatchObject({ code: 'RESOURCE_OWNER_STALE' })
  })

  it('keeps the newest live claim recoverable after the same intent expires and is replaced', async () => {
    const { first, clock } = await fixture()
    const original = await first.reserve({ agentId: 'npc-a', intentId: 'same-intent', costs: [{ resource: 'ore', amount: 1 }], now: clock.now() })
    expect(original.granted).toBe(true)
    clock.advance(51)
    const replacement = await first.reserve({ agentId: 'npc-a', intentId: 'same-intent', costs: [{ resource: 'ore', amount: 1 }], now: clock.now() })
    expect(replacement.granted).toBe(true)
    if (!replacement.granted) return
    expect(await first.recover('npc-a', 'same-intent', clock.now())).toEqual(replacement.reservation)
  })
})
