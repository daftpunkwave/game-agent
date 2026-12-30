/**
 * Responsibilities: Verify the remote ResourceCoordinator HTTP client and server boundary.
 * Contracts: The server clock is authoritative, owner fences survive the wire, and stale mutations return stable conflict codes.
 * Constraints: Uses Web Request and Response objects without an external network.
 */
import { describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ManualClock } from '@game-agent/ports'
import { FileResourceCoordinator, HttpResourceCoordinator, createResourceCoordinatorHttpHandler } from '../src/index.ts'

describe('remote resource coordination', () => {
  it('uses the server clock and fences an old owner through HTTP', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'game-agent-resource-http-'))
    const clock = new ManualClock(100)
    try {
      const local = new FileResourceCoordinator(join(directory, 'remote.json'), clock, { capacities: { ore: 2 }, leaseMs: 50 })
      const handler = createResourceCoordinatorHttpHandler(local, { now: () => clock.now() })
      const remote = new HttpResourceCoordinator({
        baseUrl: 'https://coordinator.invalid',
        fetch: async (url, init) => handler(new Request(String(url), init)),
      })
      const ownerA = await remote.acquireOwner({ agentId: 'npc-a', ownerId: 'host-a', epoch: 1 }, 9_999)
      const reserved = await remote.reserve({ agentId: 'npc-a', intentId: 'intent-a', costs: [{ resource: 'ore', amount: 1 }], now: 9_999, owner: ownerA })
      expect(reserved.granted).toBe(true)
      if (!reserved.granted) return
      expect(reserved.reservation.leaseUntil).toBe(150)
      expect(await remote.inspect()).toEqual([{ resource: 'ore', capacity: 2, reserved: 1, available: 1 }])
      const ownerB = await remote.acquireOwner({ agentId: 'npc-a', ownerId: 'host-b', epoch: 2 }, 9_999)
      await expect(remote.commit(reserved.reservation)).rejects.toMatchObject({ code: 'RESOURCE_OWNER_STALE' })
      expect(await remote.recover('npc-a', 'intent-a', 9_999, ownerB)).toBeUndefined()
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('turns a remote timeout into a coordinator error without retrying', async () => {
    let calls = 0
    const remote = new HttpResourceCoordinator({
      baseUrl: 'https://coordinator.invalid', timeoutMs: 5,
      fetch: async () => { calls += 1; await new Promise(resolve => setTimeout(resolve, 20)); throw new Error('offline') },
    })
    await expect(remote.inspect()).rejects.toMatchObject({ code: 'RESOURCE_COORDINATOR_TIMEOUT' })
    expect(calls).toBe(1)
  })

  it('does not expose server exception text through the remote client', async () => {
    const diagnostics: unknown[] = []
    const handler = createResourceCoordinatorHttpHandler({
      reserve: async () => ({ granted: false as const, reason: 'invalid' as const }),
      renew: async () => undefined,
      release: async () => { throw new Error('secret database connection') },
      commit: async () => { throw new Error('secret database connection') },
      recover: async () => undefined,
      inspect: async () => { throw new Error('secret database connection') },
    }, { onError: error => diagnostics.push(error) })
    const remote = new HttpResourceCoordinator({ baseUrl: 'https://coordinator.invalid', fetch: async (url, init) => handler(new Request(String(url), init)) })
    await expect(remote.inspect()).rejects.toMatchObject({ code: 'RESOURCE_COORDINATOR_FAILED', message: 'Resource coordinator request failed' })
    expect(diagnostics).toHaveLength(1)
  })

  it('rejects malformed settlement payloads as client errors', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'game-agent-resource-invalid-'))
    try {
      const clock = new ManualClock(100)
      const local = new FileResourceCoordinator(join(directory, 'remote.json'), clock)
      const handler = createResourceCoordinatorHttpHandler(local, { now: () => clock.now() })
      const remote = new HttpResourceCoordinator({ baseUrl: 'https://coordinator.invalid', fetch: async (url, init) => handler(new Request(String(url), init)) })
      await expect(remote.commit({} as never)).rejects.toMatchObject({ code: 'INVALID_RESOURCE_RESERVATION' })
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
