/** Concurrent schema initialization and WAL publication. @module */
import { expect, it, vi } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { meta, oneTurnLog } from '../../session-persistence/tests/contract.ts'
import { persistenceFixture } from './fixtures/persistence.ts'

it('retries WAL activation after a competing initializer releases its lock', async () => {
  const fixture = await persistenceFixture()
  const backend = await fixture.mount('sqlite')
  await mkdir(join(fixture.root, '.segments'))
  const blocker = new DatabaseSync(join(fixture.root, '.segments', 'sessions.sqlite'))
  try {
    blocker.exec('BEGIN IMMEDIATE')
    let contention: unknown
    // oxlint-disable-next-line typescript/unbound-method -- Forwarded with the intercepted connection as receiver.
    const execute = DatabaseSync.prototype.exec
    const spy = vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql) {
      try { execute.call(this, sql) }
      catch (error) {
        if (sql.includes('PRAGMA journal_mode = WAL') && contention === undefined) {
          contention = error
          execute.call(blocker, 'ROLLBACK')
        }
        throw error
      }
    })
    try {
      const header = meta('contended-initialization')
      const writer = await backend.persistence.create(header)
      await writer.append(oneTurnLog())
      await writer.close()
      expect(contention).toMatchObject({ errcode: 5 })
      await using reader = await backend.persistence.open(header.id, 'read')
      expect((await reader.read()).events).toEqual(oneTurnLog())
    } finally { spy.mockRestore() }
  } finally { blocker.close() }
})

it('preserves the SQLite busy error when the WAL activation wait budget expires', async () => {
  const fixture = await persistenceFixture()
  const backend = await fixture.mount('sqlite')
  const busy = Object.assign(new Error('database is locked'), { errcode: 5 })
  let attempts = 0
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => attempts < 2 ? 0 : 5000)
  // oxlint-disable-next-line typescript/unbound-method -- Forwarded with the intercepted connection as receiver.
  const execute = DatabaseSync.prototype.exec
  const spy = vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql) {
    if (sql.includes('PRAGMA journal_mode = WAL')) {
      attempts += 1
      throw busy
    }
    execute.call(this, sql)
  })
  try {
    await expect(backend.persistence.create(meta('busy-deadline'))).rejects.toBe(busy)
    expect(attempts).toBe(2)
  } finally { spy.mockRestore(); clock.mockRestore() }
  const writer = await backend.persistence.create(meta('after-contention'))
  await writer.append(oneTurnLog())
  await writer.close()
})

it.each([
  new Error('journal mode failed'),
  Object.assign(new Error('database table is locked'), { errcode: 6 }),
])('propagates WAL failures other than SQLite busy (%s)', async (failure) => {
  const fixture = await persistenceFixture()
  const backend = await fixture.mount('sqlite')
  // oxlint-disable-next-line typescript/unbound-method -- Forwarded with the intercepted connection as receiver.
  const execute = DatabaseSync.prototype.exec
  const spy = vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql) {
    if (sql.includes('PRAGMA journal_mode = WAL')) throw failure
    execute.call(this, sql)
  })
  try { await expect(backend.persistence.create(meta('wal-failure'))).rejects.toBe(failure) }
  finally { spy.mockRestore() }
})

it('initializes the schema once when two providers create Sessions simultaneously', async () => {
  const fixture = await persistenceFixture()
  const first = await fixture.mount('sqlite')
  const second = await fixture.mount('sqlite')
  const writers = await Promise.all([
    first.persistence.create(meta('first-provider')),
    second.persistence.create(meta('second-provider')),
  ])
  await Promise.all(writers.map(writer => writer.append(oneTurnLog())))
  await Promise.all(writers.map(writer => writer.close()))
  expect((await first.persistence.list()).map(entry => entry.header.id).sort()).toEqual(['first-provider', 'second-provider'])
})

it('reopens on a new connection when initialization fails with SQLITE_READONLY', async () => {
  const fixture = await persistenceFixture()
  const backend = await fixture.mount('sqlite')
  const readonly = Object.assign(new Error('attempt to write a readonly database'), { errcode: 8 })
  const beginConnections: DatabaseSync[] = []
  // oxlint-disable-next-line typescript/unbound-method -- Forwarded with its database receiver.
  const execute = DatabaseSync.prototype.exec
  const spy = vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql) {
    if (sql === 'BEGIN IMMEDIATE') beginConnections.push(this)
    if (sql === 'BEGIN IMMEDIATE' && beginConnections.length === 1) throw readonly
    execute.call(this, sql)
  })
  try {
    const header = meta('readonly-initialization')
    const writer = await backend.persistence.create(header)
    await writer.append(oneTurnLog())
    await writer.close()
    expect(beginConnections.length).toBeGreaterThanOrEqual(2)
    expect(Object.is(beginConnections[1], beginConnections[0])).toBe(false)
    await using reader = await backend.persistence.open(header.id, 'read')
    expect((await reader.read()).events).toEqual(oneTurnLog())
  } finally { spy.mockRestore() }
})

it('preserves the SQLite readonly error when the initialization retry budget expires', async () => {
  const fixture = await persistenceFixture()
  const backend = await fixture.mount('sqlite')
  const readonly = Object.assign(new Error('attempt to write a readonly database'), { errcode: 8 })
  let calls = 0
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => calls++ < 1 ? 0 : 10_000)
  let begins = 0
  // oxlint-disable-next-line typescript/unbound-method -- Forwarded with its database receiver.
  const execute = DatabaseSync.prototype.exec
  const spy = vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql) {
    if (sql === 'BEGIN IMMEDIATE') {
      begins += 1
      throw readonly
    }
    execute.call(this, sql)
  })
  try {
    await expect(backend.persistence.create(meta('readonly-deadline'))).rejects.toBe(readonly)
    expect(begins).toBe(1)
  } finally { spy.mockRestore(); clock.mockRestore() }
  const writer = await backend.persistence.create(meta('after-readonly-deadline'))
  await writer.close()
})

it('reopens on a new connection when the initialization COMMIT fails with SQLITE_READONLY', async () => {
  const fixture = await persistenceFixture()
  const backend = await fixture.mount('sqlite')
  const readonly = Object.assign(new Error('attempt to write a readonly database'), { errcode: 8 })
  const beginConnections: DatabaseSync[] = []
  let commits = 0
  // oxlint-disable-next-line typescript/unbound-method -- Forwarded with its database receiver.
  const execute = DatabaseSync.prototype.exec
  const spy = vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql) {
    if (sql === 'BEGIN IMMEDIATE') beginConnections.push(this)
    if (sql === 'COMMIT') {
      commits += 1
      if (commits === 1) throw readonly
    }
    execute.call(this, sql)
  })
  try {
    const header = meta('readonly-initialization-commit')
    const writer = await backend.persistence.create(header)
    await writer.append(oneTurnLog())
    await writer.close()
    expect(commits).toBeGreaterThanOrEqual(2)
    expect(beginConnections.length).toBeGreaterThanOrEqual(2)
    expect(Object.is(beginConnections[1], beginConnections[0])).toBe(false)
    await using reader = await backend.persistence.open(header.id, 'read')
    expect((await reader.read()).events).toEqual(oneTurnLog())
  } finally { spy.mockRestore() }
})

it('checks the initialization deadline again after yielding to retry SQLITE_READONLY', async () => {
  const fixture = await persistenceFixture()
  const backend = await fixture.mount('sqlite')
  const readonly = Object.assign(new Error('attempt to write a readonly database'), { errcode: 8 })
  let calls = 0
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => calls++ < 3 ? 0 : 10_000)
  let begins = 0
  // oxlint-disable-next-line typescript/unbound-method -- Forwarded with its database receiver.
  const execute = DatabaseSync.prototype.exec
  const spy = vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql) {
    if (sql === 'BEGIN IMMEDIATE') {
      begins += 1
      throw readonly
    }
    execute.call(this, sql)
  })
  try {
    await expect(backend.persistence.create(meta('readonly-after-yield'))).rejects.toBe(readonly)
    expect(begins).toBe(1)
  } finally { spy.mockRestore(); clock.mockRestore() }
  const writer = await backend.persistence.create(meta('after-readonly-yield-deadline'))
  await writer.close()
})

it('enables WAL before publishing the schema to a concurrent reader', async () => {
  const fixture = await persistenceFixture()
  const backend = await fixture.mount('sqlite')
  let snapshot: DatabaseSync | undefined
  // oxlint-disable-next-line typescript/unbound-method -- Forwarded with its database receiver.
  const execute = DatabaseSync.prototype.exec
  const spy = vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql) {
    execute.call(this, sql)
    if (sql === 'COMMIT' && snapshot === undefined) {
      snapshot = new DatabaseSync(join(fixture.root, '.segments', 'sessions.sqlite'), { readOnly: true })
      execute.call(snapshot, 'BEGIN')
      expect(snapshot.prepare('SELECT COUNT(*) AS count FROM traces').get()?.count).toBe(0)
    }
  })
  try {
    const header = meta('wal-reader')
    const writer = await backend.persistence.create(header)
    await writer.append(oneTurnLog())
    await writer.close()
    expect(snapshot).toBeDefined()
    expect(snapshot?.prepare('SELECT COUNT(*) AS count FROM traces').get()?.count).toBe(0)
    expect((await backend.persistence.stat(header.id))?.eventCount).toBe(oneTurnLog().length)
  } finally {
    spy.mockRestore()
    snapshot?.close()
  }
})

it('refreshes the SQLite busy timeout before each lock-sensitive initialization step', async () => {
  const fixture = await persistenceFixture()
  const backend = await fixture.mount('sqlite')
  const busy = Object.assign(new Error('database is locked'), { errcode: 5 })
  const statements: string[] = []
  let walAttempts = 0
  // oxlint-disable-next-line typescript/unbound-method -- Forwarded with its database receiver.
  const execute = DatabaseSync.prototype.exec
  const spy = vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql) {
    statements.push(sql)
    if (sql === 'PRAGMA journal_mode = WAL' && walAttempts++ === 0) throw busy
    return execute.call(this, sql)
  })
  try {
    const writer = await backend.persistence.create(meta('busy-timeout-refresh'))
    await writer.close()
  } finally { spy.mockRestore() }
  const timeouts = statements.filter(statement => statement.startsWith('PRAGMA busy_timeout = ')).map(statement => Number(statement.slice('PRAGMA busy_timeout = '.length)))
  expect(timeouts.length).toBeGreaterThanOrEqual(4)
  expect(timeouts.every(timeout => Number.isInteger(timeout) && timeout >= 0 && timeout <= 5_000)).toBe(true)
})
