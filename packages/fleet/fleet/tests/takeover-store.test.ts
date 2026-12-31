/**
 * Responsibilities: Verify durable takeover records survive concurrent host snapshots.
 * Contracts: Independent intent writes are preserved, and stale non-terminal snapshots cannot regress a terminal record.
 * Constraints: Uses two file-store instances against one temporary document and no game-specific behavior.
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { FileLockError } from '@game-agent/atomic-write'
import { TAKEOVER_COMMAND_FORMAT, type TakeoverCommandRecord } from '@game-agent/contracts'
import { FileTakeoverCommandStore } from '../src/index.ts'

let temporary: string | undefined

afterEach(async () => {
  if (temporary !== undefined) await rm(temporary, { recursive: true, force: true })
  temporary = undefined
})

function record(intentId: string, state: TakeoverCommandRecord['state'] = 'pending', updatedAt = 0): TakeoverCommandRecord {
  return {
    format: TAKEOVER_COMMAND_FORMAT,
    agentId: 'agent-a',
    account: 'account-a',
    leaseId: 'lease-a',
    intent: {
      intentId,
      agentId: 'agent-a',
      action: 'gather',
      args: { resource: 'wood' },
      source: 'operator',
      issuedAt: 0,
      idempotencyKey: `key-${intentId}`,
    },
    state,
    issuedAt: 0,
    updatedAt,
  }
}

describe('FileTakeoverCommandStore', () => {
  it('preserves independent snapshots from concurrent hosts', async () => {
    temporary = await mkdtemp(join(tmpdir(), 'game-agent-takeover-store-'))
    const path = join(temporary, 'commands.json')
    const first = new FileTakeoverCommandStore(path)
    const second = new FileTakeoverCommandStore(path)

    await Promise.all([
      first.save('agent-a', [record('intent-a')]),
      second.save('agent-a', [record('intent-b')]),
    ])

    expect((await first.load('agent-a')).map(item => item.intent.intentId)).toEqual(['intent-a', 'intent-b'])
  })

  it('does not let a stale snapshot regress a terminal command', async () => {
    temporary = await mkdtemp(join(tmpdir(), 'game-agent-takeover-store-'))
    const path = join(temporary, 'commands.json')
    const first = new FileTakeoverCommandStore(path)
    const second = new FileTakeoverCommandStore(path)

    await first.save('agent-a', [record('intent-a', 'succeeded', 10)])
    await second.save('agent-a', [record('intent-a', 'pending', 20)])

    await expect(first.load('agent-a')).resolves.toEqual([expect.objectContaining({ intent: expect.objectContaining({ intentId: 'intent-a' }), state: 'succeeded', updatedAt: 10 })])
  })

  it('keeps a stale shared-filesystem lock for operator recovery', async () => {
    temporary = await mkdtemp(join(tmpdir(), 'game-agent-takeover-store-'))
    const path = join(temporary, 'commands.json')
    await writeFile(`${path}.lock`, '2000000000\n')
    const store = new FileTakeoverCommandStore(path, 50)

    await expect(store.save('agent-a', [record('intent-a')])).rejects.toBeInstanceOf(FileLockError)
    await expect(readFile(`${path}.lock`, 'utf8')).resolves.toBe('2000000000\n')
    const inspection = await store.inspectLock()
    expect(inspection.record).toBe('2000000000\n')
    await expect(store.clearLock('1999999999\n')).resolves.toMatchObject({ status: 'unchanged' })
    await expect(store.clearLock(inspection.record!)).resolves.toMatchObject({ status: 'removed' })
    await expect(store.save('agent-a', [record('intent-a')])).resolves.toBeUndefined()
    await expect(store.load('agent-a')).resolves.toEqual([expect.objectContaining({ intent: expect.objectContaining({ intentId: 'intent-a' }) })])
  })
})
