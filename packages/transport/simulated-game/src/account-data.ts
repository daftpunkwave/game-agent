/**
 * Responsibilities: Define the account data store a game server offers for data that follows an account (memories, persona, skills), and implement it in memory.
 * Contracts: Entries are addressed by (account, namespace, key) and carry a revision that grows by one on every write. `expectedRevision` turns a write or delete into compare-and-set: 0 means "must not exist yet", any other number must equal the current revision; a mismatch rejects with `ACCOUNT_DATA_CONFLICT`. Names match `DATA_NAME_PATTERN`; values are JSON with a bounded serialized size.
 * Constraints: Stores never interpret values. Implementations must be safe to call concurrently for the same entry (writes are serialized per account) and must not let one account reach another's entries.
 */
import type { JsonValue } from '@game-agent/contracts'
import { GameAgentError } from '@game-agent/error'
import type { Clock } from '@game-agent/ports'

/** Allowed namespace and key names. */
export const DATA_NAME_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,127}$/

/** Default limit of one serialized value. */
export const DEFAULT_MAX_VALUE_BYTES = 256 * 1024

/** One stored entry. */
export interface AccountDataEntry {
  readonly namespace: string
  readonly key: string
  readonly value: JsonValue
  readonly revision: number
  /** Base-clock time of the last write. */
  readonly updatedAt: number
}

/** Entry metadata returned by listings. */
export type AccountDataSummary = Omit<AccountDataEntry, 'value'>

/** Storage of data that follows an account. */
export interface AccountDataStore {
  list(accountId: string, namespace?: string): Promise<AccountDataSummary[]>
  get(accountId: string, namespace: string, key: string): Promise<AccountDataEntry | undefined>
  /** @throws GameAgentError `ACCOUNT_DATA_CONFLICT`, `ACCOUNT_DATA_INVALID`, or `ACCOUNT_DATA_TOO_LARGE`. */
  put(accountId: string, namespace: string, key: string, value: JsonValue, expectedRevision?: number): Promise<AccountDataEntry>
  /** @returns whether an entry was removed. @throws GameAgentError `ACCOUNT_DATA_CONFLICT` on a revision mismatch. */
  delete(accountId: string, namespace: string, key: string, expectedRevision?: number): Promise<boolean>
}

/** Check names and value size; shared by every implementation so they reject the same inputs. */
export function checkAccountDataInput(namespace: string, key: string, value: JsonValue | undefined, maxValueBytes: number): void {
  if (!DATA_NAME_PATTERN.test(namespace)) throw new GameAgentError(`namespace must match ${DATA_NAME_PATTERN}`, 'ACCOUNT_DATA_INVALID')
  if (!DATA_NAME_PATTERN.test(key)) throw new GameAgentError(`key must match ${DATA_NAME_PATTERN}`, 'ACCOUNT_DATA_INVALID')
  if (value === undefined) return
  const bytes = new TextEncoder().encode(JSON.stringify(value)).length
  if (bytes > maxValueBytes) throw new GameAgentError(`value is ${bytes} bytes; the limit is ${maxValueBytes}`, 'ACCOUNT_DATA_TOO_LARGE')
}

/** Reject a compare-and-set whose expectation does not hold. */
export function checkExpectedRevision(current: number | undefined, expected: number | undefined): void {
  if (expected === undefined) return
  if ((current ?? 0) !== expected) {
    throw new GameAgentError(`expected revision ${expected}, found ${current ?? 0}`, 'ACCOUNT_DATA_CONFLICT')
  }
}

/** Entries of one account, keyed by `namespace/key`. */
export type AccountEntries = Map<string, AccountDataEntry>

/** Map key of one entry. */
export function entryId(namespace: string, key: string): string {
  return `${namespace}/${key}`
}

/** Sorted summaries of an account's entries. */
export function summarize(entries: AccountEntries | undefined, namespace?: string): AccountDataSummary[] {
  const result: AccountDataSummary[] = []
  for (const entry of entries?.values() ?? []) {
    if (namespace !== undefined && entry.namespace !== namespace) continue
    result.push({ namespace: entry.namespace, key: entry.key, revision: entry.revision, updatedAt: entry.updatedAt })
  }
  return result.sort((left, right) => (left.namespace === right.namespace ? (left.key < right.key ? -1 : left.key > right.key ? 1 : 0) : left.namespace < right.namespace ? -1 : 1))
}

/** Process-local store; contents vanish with the process. */
export class MemoryAccountDataStore implements AccountDataStore {
  private readonly accounts = new Map<string, AccountEntries>()
  private readonly clock: Clock
  private readonly maxValueBytes: number

  constructor(clock: Clock, options: { readonly maxValueBytes?: number } = {}) {
    this.clock = clock
    this.maxValueBytes = options.maxValueBytes ?? DEFAULT_MAX_VALUE_BYTES
  }

  async list(accountId: string, namespace?: string): Promise<AccountDataSummary[]> {
    return summarize(this.accounts.get(accountId), namespace)
  }

  async get(accountId: string, namespace: string, key: string): Promise<AccountDataEntry | undefined> {
    checkAccountDataInput(namespace, key, undefined, this.maxValueBytes)
    const entry = this.accounts.get(accountId)?.get(entryId(namespace, key))
    return entry === undefined ? undefined : structuredClone(entry)
  }

  async put(accountId: string, namespace: string, key: string, value: JsonValue, expectedRevision?: number): Promise<AccountDataEntry> {
    checkAccountDataInput(namespace, key, value, this.maxValueBytes)
    const entries = this.accounts.get(accountId) ?? new Map<string, AccountDataEntry>()
    const current = entries.get(entryId(namespace, key))
    checkExpectedRevision(current?.revision, expectedRevision)
    const entry: AccountDataEntry = { namespace, key, value: structuredClone(value), revision: (current?.revision ?? 0) + 1, updatedAt: this.clock.now() }
    entries.set(entryId(namespace, key), entry)
    this.accounts.set(accountId, entries)
    return structuredClone(entry)
  }

  async delete(accountId: string, namespace: string, key: string, expectedRevision?: number): Promise<boolean> {
    checkAccountDataInput(namespace, key, undefined, this.maxValueBytes)
    const entries = this.accounts.get(accountId)
    const current = entries?.get(entryId(namespace, key))
    checkExpectedRevision(current?.revision, expectedRevision)
    return entries?.delete(entryId(namespace, key)) ?? false
  }
}
