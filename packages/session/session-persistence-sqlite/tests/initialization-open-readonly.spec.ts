/** SQLite initialization open-retry and bounded busy timeout behavior. @module */
import { expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ failOpen: 0, timeouts: [] as number[] }))

vi.mock('node:sqlite', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:sqlite')>()
  return {
    ...actual,
    DatabaseSync: class extends actual.DatabaseSync {
      constructor(...args: ConstructorParameters<typeof actual.DatabaseSync>) {
        state.timeouts.push((args[1] as { timeout?: number } | undefined)?.timeout ?? 0)
        if (state.failOpen > 0) {
          state.failOpen -= 1
          throw Object.assign(new Error('attempt to write a readonly database'), { errcode: 8 })
        }
        super(...args)
      }
    },
  }
})

import { meta } from '../../session-persistence/tests/contract.ts'
import { persistenceFixture } from './fixtures/persistence.ts'

it('retries opening after SQLITE_READONLY and bounds the next busy timeout to the remaining budget', async () => {
  const fixture = await persistenceFixture()
  const backend = await fixture.mount('sqlite')
  state.failOpen = 1
  state.timeouts.length = 0
  const times = [0, 0, 0, 4_000, 4_500]
  let index = 0
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => times[Math.min(index++, times.length - 1)] ?? 0)
  try {
    const header = meta('readonly-open-retry')
    const writer = await backend.persistence.create(header)
    await writer.close()
  } finally { clock.mockRestore() }
  expect(state.timeouts).toEqual([5_000, 500])
})
