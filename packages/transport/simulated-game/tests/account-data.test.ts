/**
 * Responsibilities: Verify both account data stores against the same contract: read, write, list, delete, revisions, compare-and-set conflicts, name and size limits, account isolation, and persistence across store instances for the file store.
 * Contracts: The file store writes into a fresh temporary directory per test.
 * Constraints: Temporary directories are removed after each test.
 */
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ManualClock } from '@game-agent/ports'
import { FileAccountDataStore, MemoryAccountDataStore, type AccountDataStore } from '../src/index.ts'

const directories: string[] = []
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

async function tempDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'game-agent-account-data-'))
  directories.push(directory)
  return directory
}

const stores: { readonly name: string; create(clock: ManualClock): Promise<AccountDataStore> }[] = [
  { name: 'memory', create: async (clock) => new MemoryAccountDataStore(clock, { maxValueBytes: 64 }) },
  { name: 'file', create: async (clock) => new FileAccountDataStore(await tempDirectory(), clock, { maxValueBytes: 64 }) },
]

describe.each(stores)('$name account data store', ({ create }) => {
  it('writes, reads, lists, and deletes entries with growing revisions', async () => {
    const clock = new ManualClock(100)
    const store = await create(clock)
    expect(await store.get('account-1', 'memory', 'plan')).toBeUndefined()
    expect(await store.put('account-1', 'memory', 'plan', { goal: 'walls' })).toEqual({ namespace: 'memory', key: 'plan', value: { goal: 'walls' }, revision: 1, updatedAt: 100 })
    clock.advance(5)
    await store.put('account-1', 'memory', 'plan', { goal: 'troops' })
    await store.put('account-1', 'persona', 'style', 'patient')
    expect(await store.get('account-1', 'memory', 'plan')).toEqual({ namespace: 'memory', key: 'plan', value: { goal: 'troops' }, revision: 2, updatedAt: 105 })
    expect(await store.list('account-1')).toEqual([
      { namespace: 'memory', key: 'plan', revision: 2, updatedAt: 105 },
      { namespace: 'persona', key: 'style', revision: 1, updatedAt: 105 },
    ])
    expect((await store.list('account-1', 'persona')).map((entry) => entry.key)).toEqual(['style'])
    expect(await store.list('account-2')).toEqual([])
    expect(await store.delete('account-1', 'memory', 'plan')).toBe(true)
    expect(await store.delete('account-1', 'memory', 'plan')).toBe(false)
  })

  it('rejects conflicting revisions, invalid names, and oversized values', async () => {
    const store = await create(new ManualClock(0))
    await expect(store.put('account-1', 'memory', 'plan', 1, 1)).rejects.toMatchObject({ code: 'ACCOUNT_DATA_CONFLICT' })
    await store.put('account-1', 'memory', 'plan', 1, 0)
    await expect(store.put('account-1', 'memory', 'plan', 2, 0)).rejects.toMatchObject({ code: 'ACCOUNT_DATA_CONFLICT' })
    await store.put('account-1', 'memory', 'plan', 2, 1)
    await expect(store.delete('account-1', 'memory', 'plan', 1)).rejects.toMatchObject({ code: 'ACCOUNT_DATA_CONFLICT' })
    await expect(store.put('account-1', '../escape', 'plan', 1)).rejects.toMatchObject({ code: 'ACCOUNT_DATA_INVALID' })
    await expect(store.put('account-1', 'memory', 'Plan A', 1)).rejects.toMatchObject({ code: 'ACCOUNT_DATA_INVALID' })
    await expect(store.put('account-1', 'memory', 'big', 'x'.repeat(100))).rejects.toMatchObject({ code: 'ACCOUNT_DATA_TOO_LARGE' })
    expect((await store.get('account-1', 'memory', 'plan'))?.value).toBe(2)
  })

  it('serializes concurrent writers of one account', async () => {
    const store = await create(new ManualClock(0))
    await Promise.all(Array.from({ length: 10 }, (_, index) => store.put('account-1', 'memory', `k${index}`, index)))
    expect((await store.list('account-1')).length).toBe(10)
  })
})

describe('FileAccountDataStore', () => {
  it('keeps data across store instances and refuses account ids that could leave its directory', async () => {
    const directory = await tempDirectory()
    const clock = new ManualClock(0)
    await new FileAccountDataStore(directory, clock).put('account-1', 'memory', 'plan', { goal: 'walls' })
    expect((await new FileAccountDataStore(directory, clock).get('account-1', 'memory', 'plan'))?.value).toEqual({ goal: 'walls' })
    await expect(new FileAccountDataStore(directory, clock).put('../outside', 'memory', 'plan', 1)).rejects.toMatchObject({ code: 'ACCOUNT_DATA_INVALID' })
    expect((await readdir(directory)).sort()).toEqual(['account-1.json'])
  })

  it('refuses a file with an unknown format instead of overwriting it', async () => {
    const directory = await tempDirectory()
    await writeFile(join(directory, 'account-1.json'), JSON.stringify({ format: 'other', entries: [] }))
    const store = new FileAccountDataStore(directory, new ManualClock(0))
    await expect(store.put('account-1', 'memory', 'plan', 1)).rejects.toMatchObject({ code: 'ACCOUNT_DATA_CORRUPT' })
  })
})
