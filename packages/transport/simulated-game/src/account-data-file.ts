/**
 * Responsibilities: Persist account data as one JSON document per account under a directory, so data survives server restarts.
 * Contracts: Same behavior as `MemoryAccountDataStore` (see `account-data.ts`). Each write replaces the account's file atomically; writes to one account are serialized in this process. File names are the account ids, which callers validate against `ACCOUNT_ID_PATTERN`.
 * Constraints: One server process owns a directory; concurrent processes on the same directory are not coordinated. Files are created owner-only.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeFileAtomic } from '@game-agent/atomic-write'
import type { JsonValue } from '@game-agent/contracts'
import { GameAgentError } from '@game-agent/error'
import type { Clock } from '@game-agent/ports'
import { ACCOUNT_ID_PATTERN } from './accounts.ts'
import {
  DEFAULT_MAX_VALUE_BYTES,
  checkAccountDataInput,
  checkExpectedRevision,
  entryId,
  summarize,
  type AccountDataEntry,
  type AccountDataStore,
  type AccountDataSummary,
  type AccountEntries,
} from './account-data.ts'

/** On-disk document of one account. */
interface AccountDocument {
  readonly format: typeof DOCUMENT_FORMAT
  readonly entries: readonly AccountDataEntry[]
}

const DOCUMENT_FORMAT = 'game-agent.account-data/v1'

/** Account data stored as one JSON file per account. */
export class FileAccountDataStore implements AccountDataStore {
  private readonly directory: string
  private readonly clock: Clock
  private readonly maxValueBytes: number
  private readonly chains = new Map<string, Promise<unknown>>()

  constructor(directory: string, clock: Clock, options: { readonly maxValueBytes?: number } = {}) {
    this.directory = directory
    this.clock = clock
    this.maxValueBytes = options.maxValueBytes ?? DEFAULT_MAX_VALUE_BYTES
  }

  async list(accountId: string, namespace?: string): Promise<AccountDataSummary[]> {
    return summarize(await this.read(accountId), namespace)
  }

  async get(accountId: string, namespace: string, key: string): Promise<AccountDataEntry | undefined> {
    checkAccountDataInput(namespace, key, undefined, this.maxValueBytes)
    return (await this.read(accountId)).get(entryId(namespace, key))
  }

  async put(accountId: string, namespace: string, key: string, value: JsonValue, expectedRevision?: number): Promise<AccountDataEntry> {
    checkAccountDataInput(namespace, key, value, this.maxValueBytes)
    return this.serialize(accountId, async () => {
      const entries = await this.read(accountId)
      const current = entries.get(entryId(namespace, key))
      checkExpectedRevision(current?.revision, expectedRevision)
      const entry: AccountDataEntry = { namespace, key, value, revision: (current?.revision ?? 0) + 1, updatedAt: this.clock.now() }
      entries.set(entryId(namespace, key), entry)
      await this.write(accountId, entries)
      return entry
    })
  }

  async delete(accountId: string, namespace: string, key: string, expectedRevision?: number): Promise<boolean> {
    checkAccountDataInput(namespace, key, undefined, this.maxValueBytes)
    return this.serialize(accountId, async () => {
      const entries = await this.read(accountId)
      const current = entries.get(entryId(namespace, key))
      checkExpectedRevision(current?.revision, expectedRevision)
      if (current === undefined) return false
      entries.delete(entryId(namespace, key))
      await this.write(accountId, entries)
      return true
    })
  }

  private path(accountId: string): string {
    // Account ids are validated here as well so a caller bug can never turn into a path outside the directory.
    if (!ACCOUNT_ID_PATTERN.test(accountId)) throw new GameAgentError(`account id must match ${ACCOUNT_ID_PATTERN}`, 'ACCOUNT_DATA_INVALID')
    return join(this.directory, `${accountId}.json`)
  }

  private async read(accountId: string): Promise<AccountEntries> {
    let text: string
    try {
      text = await readFile(this.path(accountId), 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Map()
      throw error
    }
    const document = JSON.parse(text) as AccountDocument
    if (document.format !== DOCUMENT_FORMAT || !Array.isArray(document.entries)) {
      throw new GameAgentError(`account data file of ${accountId} has an unknown format`, 'ACCOUNT_DATA_CORRUPT')
    }
    return new Map(document.entries.map((entry) => [entryId(entry.namespace, entry.key), entry]))
  }

  private async write(accountId: string, entries: AccountEntries): Promise<void> {
    const document: AccountDocument = { format: DOCUMENT_FORMAT, entries: [...entries.values()] }
    await writeFileAtomic(this.path(accountId), `${JSON.stringify(document, null, 2)}\n`, { mode: 0o600, dirMode: 0o700 })
  }

  /** Run read-modify-write cycles of one account one after another. */
  private serialize<T>(accountId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.chains.get(accountId) ?? Promise.resolve()
    const next = previous.then(operation, operation)
    this.chains.set(accountId, next.catch(() => undefined))
    return next
  }
}
